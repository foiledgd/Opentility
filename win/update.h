#pragma once
/* User-approved Windows update. No worker, disk or network access until the
   browser submits an explicit request and Windows confirms the destination. */
#include <winhttp.h>
#include "updatecheck.h"

enum { U_IDLE, U_CONFIRM, U_DOWNLOADING, U_VERIFYING, U_INSTALLING, U_INSTALLED, U_RESTARTING,
       U_CANCELLED, U_NETWORK, U_INVALID, U_DISK, U_BUSY, U_FAILED };
static const char *const update_names[]={
    "idle","confirm","downloading","verifying","installing","installed","restarting",
    "cancelled","network","invalid","disk","busy","failed"
};
static HANDLE update_thread;
static volatile LONG update_state;
static UpdateRequest update_target;
static int update_restart_pending;

/* No automatic redirects or credentials. GitHub responds with a signed URL
   on its asset host. Reject every other destination, including a second hop. */
static int update_download(const WCHAR *tag,HANDLE out) {
    const WCHAR origin[]=L"https://release-assets.githubusercontent.com";
    /* The numeric path is the immutable foiledgd/Opentility repository ID. */
    const WCHAR assets[]=L"https://release-assets.githubusercontent.com/github-production-release-asset/1494181793/";
    WCHAR path[160],location[8192];
    if(FAILED(StringCchPrintfW(path,ARRAYSIZE(path),
       L"/foiledgd/Opentility/releases/download/%ls/Opentility.exe",tag)))return U_INVALID;
    HINTERNET net=WinHttpOpen(L"Opentility-Updater/1.0",WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
        WINHTTP_NO_PROXY_NAME,WINHTTP_NO_PROXY_BYPASS,0);
    if(!net)return U_NETWORK;
    HINTERNET connection=NULL,request=NULL;
    int result=U_NETWORK;
    if(!WinHttpSetTimeouts(net,7000,7000,12000,15000))goto cleanup;
    for(int hop=0;hop<2;hop++){
        connection=WinHttpConnect(net,hop ? L"release-assets.githubusercontent.com" : L"github.com",
                                   INTERNET_DEFAULT_HTTPS_PORT,0);
        if(!connection)goto cleanup;
        request=WinHttpOpenRequest(connection,L"GET",hop ? location+wcslen(origin) : path,NULL,
            WINHTTP_NO_REFERER,WINHTTP_DEFAULT_ACCEPT_TYPES,WINHTTP_FLAG_SECURE|WINHTTP_FLAG_ESCAPE_DISABLE);
        DWORD disabled=WINHTTP_DISABLE_REDIRECTS|WINHTTP_DISABLE_AUTHENTICATION|WINHTTP_DISABLE_COOKIES;
        DWORD code=0,n=sizeof code;
        if(!request || !WinHttpSetOption(request,WINHTTP_OPTION_DISABLE_FEATURE,&disabled,sizeof disabled) ||
           !WinHttpSendRequest(request,WINHTTP_NO_ADDITIONAL_HEADERS,0,WINHTTP_NO_REQUEST_DATA,0,0,0) ||
           !WinHttpReceiveResponse(request,NULL) ||
           !WinHttpQueryHeaders(request,WINHTTP_QUERY_STATUS_CODE|WINHTTP_QUERY_FLAG_NUMBER,
                                WINHTTP_HEADER_NAME_BY_INDEX,&code,&n,WINHTTP_NO_HEADER_INDEX))goto cleanup;
        if(code==200)break;
        if(hop || !(code==301 || code==302 || code==303 || code==307 || code==308))goto cleanup;
        n=sizeof location;
        if(!WinHttpQueryHeaders(request,WINHTTP_QUERY_LOCATION,WINHTTP_HEADER_NAME_BY_INDEX,
                               location,&n,WINHTTP_NO_HEADER_INDEX) ||
           wcsncmp(location,assets,ARRAYSIZE(assets)-1) || wcspbrk(location,L"\r\n\\#"))goto cleanup;
        WinHttpCloseHandle(request);request=NULL;
        WinHttpCloseHandle(connection);connection=NULL;
    }
    BYTE buf[32768];
    uint64_t deadline=ticks()+120000;
    DWORD size=0;
    for(;;){
        DWORD n=0,written=0;
        if(ticks()>deadline || !WinHttpReadData(request,buf,sizeof buf,&n))goto cleanup;
        if(!n)break;
        if(size+n>64u*1024*1024){result=U_INVALID;goto cleanup;}
        if(!WriteFile(out,buf,n,&written,NULL)||written!=n){result=U_DISK;goto cleanup;}
        size+=n;
    }
    result=size<65536 ? U_INVALID : (FlushFileBuffers(out) ? U_VERIFYING : U_DISK);
cleanup:
    if(request)WinHttpCloseHandle(request);
    if(connection)WinHttpCloseHandle(connection);
    WinHttpCloseHandle(net);
    return result;
}

/* Check the bytes actually written, retaining the original exclusive handle
   through the rename. A valid release must be a Windows x64 GUI executable
   with file version numbers matching the requested tag. */
static int update_verify(HANDLE file,const UpdateRequest *target) {
    DWORD n=GetFileSize(file,NULL);
    if(n<65536 || n>64u*1024*1024)return U_INVALID;
    HANDLE view=CreateFileMappingW(file,NULL,PAGE_READONLY,0,0,NULL);
    if(!view)return U_DISK;
    BYTE *bytes=MapViewOfFile(view,FILE_MAP_READ,0,0,0);
    BYTE sha[32];
    BCRYPT_ALG_HANDLE alg=NULL;
    BCRYPT_HASH_HANDLE hash=NULL;
    int result=U_DISK;
    if(bytes && !BCryptOpenAlgorithmProvider(&alg,BCRYPT_SHA256_ALGORITHM,NULL,0) &&
       !BCryptCreateHash(alg,&hash,NULL,0,NULL,0,0) && !BCryptHashData(hash,bytes,n,0) &&
       !BCryptFinishHash(hash,sha,sizeof sha,0)) {
        result=(!memcmp(sha,target->digest,32) && update_pe(bytes,n,target->version))
            ? U_INSTALLING:U_INVALID;
    }
    if(hash)BCryptDestroyHash(hash);
    if(alg)BCryptCloseAlgorithmProvider(alg,0);
    if(bytes)UnmapViewOfFile(bytes);
    CloseHandle(view);
    return result;
}

/* Install the checked handle, never a path that could have been exchanged
   between hashing and installation. First request the atomic replacement
   supported by modern NTFS. If a mapped image prevents direct replacement,
   move the running image aside and roll that rename back on failure. Neither
   path overwrites an existing backup or executes the new binary. */
static int update_replace(HANDLE file,const WCHAR *exe,const WCHAR *backup) {
    struct {
        DWORD flags;
        HANDLE root;
        DWORD length;
        WCHAR name[MAX_PATH];
    } rename={0};
    rename.length=(DWORD)(lstrlenW(exe)*sizeof(WCHAR));
    if(FAILED(StringCchCopyW(rename.name,ARRAYSIZE(rename.name),exe)))return U_DISK;
    DWORD attr=GetFileAttributesW(exe);
    if(attr==INVALID_FILE_ATTRIBUTES ||
       (attr&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_READONLY)))return U_DISK;
    /* Some SDK headers omit FileRenameInfoEx (22) and its two flag names. */
    if(!CopyFileW(exe,backup,TRUE))return U_DISK;
    rename.flags=3; /* REPLACE_IF_EXISTS | POSIX_SEMANTICS */
    if(SetFileInformationByHandle(file,(FILE_INFO_BY_HANDLE_CLASS)22,&rename,sizeof rename))return U_INSTALLED;
    if(!DeleteFileW(backup))return U_DISK;
    if(!MoveFileExW(exe,backup,MOVEFILE_WRITE_THROUGH))return U_DISK;
    rename.flags=0;
    if(SetFileInformationByHandle(file,FileRenameInfo,&rename,sizeof rename))return U_INSTALLED;
    if(!MoveFileExW(backup,exe,MOVEFILE_WRITE_THROUGH)){
        WCHAR msg[620];
        StringCchPrintfW(msg,ARRAYSIZE(msg),L"Could not restore the previous filename. "
            L"Your original Opentility executable is still here:\n\n%ls\n\nRename it back to:\n%ls",backup,exe);
        MessageBoxW(NULL,msg,L"Opentility update",MB_ICONERROR|MB_OK|MB_SETFOREGROUND);
    }
    return U_DISK;
}

static DWORD WINAPI update_worker(void *unused) {
    (void)unused;
    const UpdateRequest *target=&update_target;
    WCHAR exe[MAX_PATH],part[MAX_PATH],backup[MAX_PATH],tag[24],msg[800];
    DWORD random[2],size=GetModuleFileNameW(NULL,exe,ARRAYSIZE(exe));
    if(size<5 || size>=ARRAYSIZE(exe) || lstrcmpiW(exe+size-4,L".exe"))return U_DISK;
    if(!MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,target->tag,-1,tag,ARRAYSIZE(tag))||
       BCryptGenRandom(NULL,(BYTE*)random,sizeof random,BCRYPT_USE_SYSTEM_PREFERRED_RNG))return U_FAILED;
    if(FAILED(StringCchPrintfW(part,ARRAYSIZE(part),L"%ls.%08lx%08lx.part",exe,random[0],random[1])) ||
       FAILED(StringCchPrintfW(backup,ARRAYSIZE(backup),L"%ls.%08lx%08lx.bak",exe,random[0],random[1])) ||
       FAILED(StringCchPrintfW(msg,ARRAYSIZE(msg),
          L"Install Opentility %ls from github.com/foiledgd/Opentility?\n\n"
          L"This replaces the following file after verifying the GitHub SHA-256 digest:\n%ls\n\n"
          L"Your previous version will remain beside it as a .bak file. Opentility will restart "
          L"after installation. Your profiles and settings are kept.",tag,exe)))return U_DISK;
    if(MessageBoxW(NULL,msg,L"Opentility update",MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION|MB_SETFOREGROUND)!=IDYES)
        return U_CANCELLED;
    InterlockedExchange(&update_state,U_DOWNLOADING);
    HANDLE file=CreateFileW(part,GENERIC_READ|GENERIC_WRITE|DELETE,0,NULL,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,NULL);
    if(file==INVALID_HANDLE_VALUE)return U_DISK;
    int state=update_download(tag,file);
    if(state==U_VERIFYING){
        InterlockedExchange(&update_state,U_VERIFYING);
        state=update_verify(file,target);
    }
    if(state==U_INSTALLING){
        InterlockedExchange(&update_state,U_INSTALLING);
        state=update_replace(file,exe,backup);
    }
    if(state!=U_INSTALLED){
        FILE_DISPOSITION_INFO info={TRUE};
        SetFileInformationByHandle(file,FileDispositionInfo,&info,sizeof info);
    }
    CloseHandle(file);
    return (DWORD)state;
}
static int update_wait(DWORD timeout) {
    if(!update_thread)return 0;
    if(WaitForSingleObject(update_thread,timeout)!=WAIT_OBJECT_0)return 1;
    DWORD result=U_FAILED;
    if(!GetExitCodeThread(update_thread,&result) || result>=ARRAYSIZE(update_names))result=U_FAILED;
    CloseHandle(update_thread);update_thread=NULL;
    InterlockedExchange(&update_state,(LONG)result);
    return 0;
}
/* Start only the just-verified app at this launcher's fixed path. Hold a new
   read-only handle that denies writes and renames until CreateProcess has
   mapped that exact image; never execute an installer or a caller's path.
   The child inherits only a SYNCHRONIZE handle to this process and waits for
   normal shutdown, including release of the single-instance mutex. */
static const char *update_restart(int *ok) {
    *ok=0;
    if(update_restart_pending){*ok=1;return "restarting";}
    if(update_wait(0) || InterlockedCompareExchange(&update_state,0,0)!=U_INSTALLED)
        return "invalid";
    if(bus_busy(0) || gp_mode())return "busy";
    WCHAR exe[MAX_PATH],cmd[MAX_PATH+100];
    DWORD length=GetModuleFileNameW(NULL,exe,ARRAYSIZE(exe));
    if(!length || length>=ARRAYSIZE(exe))return "disk";
    HANDLE file=CreateFileW(exe,GENERIC_READ,FILE_SHARE_READ,NULL,OPEN_EXISTING,
                           FILE_FLAG_OPEN_REPARSE_POINT,NULL);
    if(file==INVALID_HANDLE_VALUE)return "disk";
    BY_HANDLE_FILE_INFORMATION info;
    const char *result="invalid";
    HANDLE parent=NULL;
    LPPROC_THREAD_ATTRIBUTE_LIST attributes=NULL;
    if(!GetFileInformationByHandle(file,&info) ||
       (info.dwFileAttributes&(FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_DIRECTORY)) ||
       update_verify(file,&update_target)!=U_INSTALLING)goto cleanup;
    if(!DuplicateHandle(GetCurrentProcess(),GetCurrentProcess(),GetCurrentProcess(),
                        &parent,SYNCHRONIZE,TRUE,0)){result="failed";goto cleanup;}
    SIZE_T size=0;
    InitializeProcThreadAttributeList(NULL,1,0,&size);
    if(!size || !(attributes=HeapAlloc(GetProcessHeap(),0,size))){result="failed";goto cleanup;}
    if(!InitializeProcThreadAttributeList(attributes,1,0,&size)){
        HeapFree(GetProcessHeap(),0,attributes);attributes=NULL;result="failed";goto cleanup;
    }
    if(!UpdateProcThreadAttribute(attributes,0,PROC_THREAD_ATTRIBUTE_HANDLE_LIST,
                                  &parent,sizeof parent,NULL,NULL) ||
       FAILED(StringCchPrintfW(cmd,ARRAYSIZE(cmd),L"\"%ls\" --resume-handle %llx",
                               exe,(unsigned long long)(uintptr_t)parent))){result="failed";goto cleanup;}
    STARTUPINFOEXW si={0};
    PROCESS_INFORMATION process={0};
    si.StartupInfo.cb=sizeof si;si.lpAttributeList=attributes;
    if(!CreateProcessW(exe,cmd,NULL,NULL,TRUE,EXTENDED_STARTUPINFO_PRESENT,
                       NULL,NULL,&si.StartupInfo,&process)){result="failed";goto cleanup;}
    CloseHandle(process.hThread);CloseHandle(process.hProcess);
    update_restart_pending=1;
    InterlockedExchange(&update_state,U_RESTARTING);
    result="restarting";*ok=1;
cleanup:
    if(attributes){DeleteProcThreadAttributeList(attributes);HeapFree(GetProcessHeap(),0,attributes);}
    if(parent)CloseHandle(parent);
    CloseHandle(file);
    return result;
}
static const char *update_action(const UpdateRequest *start,int *ok){
    int busy=update_wait(0);
    LONG state=InterlockedCompareExchange(&update_state,0,0);
    if(start && state!=U_INSTALLED && state!=U_RESTARTING){
        if(busy || bus_busy(0) || gp_mode()){*ok=0;return "busy";}
        update_target=*start;
        InterlockedExchange(&update_state,U_CONFIRM);
        update_thread=CreateThread(NULL,0,update_worker,NULL,0,NULL);
        state=update_thread?U_CONFIRM:U_FAILED;
        if(!update_thread)InterlockedExchange(&update_state,state);
    }
    *ok=state<=U_RESTARTING;
    return update_names[state];
}
