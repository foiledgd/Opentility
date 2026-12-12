#pragma once
#include "pins.h"

/* Extract a specific resource into a new per-user directory. No search path
   and no externally supplied filename. Hold it read-only until use ends. */
typedef struct {
    WCHAR folder[MAX_PATH], path[MAX_PATH];
    HANDLE lock;
    BOOL created;
} BundleFile;
static BundleFile controller_dll;

static void bundle_release(BundleFile *f) {
    if(f->lock && f->lock!=INVALID_HANDLE_VALUE) CloseHandle(f->lock);
    if(f->created) DeleteFileW(f->path);
    if(*f->folder) RemoveDirectoryW(f->folder);
    ZeroMemory(f,sizeof(*f));
}

static BOOL bundle_extract(BundleFile *f, WORD id, const WCHAR *name, const BYTE pin[32]) {
    HMODULE module=GetModuleHandleW(NULL);
    HRSRC res=FindResourceW(module,MAKEINTRESOURCEW(id),RT_RCDATA);
    HGLOBAL data=res ? LoadResource(module,res) : NULL;
    const BYTE *bytes=data ? LockResource(data) : NULL;
    DWORD length=bytes ? SizeofResource(module,res) : 0;
    DWORD random[4];
    WCHAR root[MAX_PATH], folder[MAX_PATH];
    if(!length || BCryptGenRandom(NULL,(BYTE *)random,sizeof random,BCRYPT_USE_SYSTEM_PREFERRED_RNG) ||
        FAILED(SHGetFolderPathW(NULL,CSIDL_LOCAL_APPDATA,NULL,SHGFP_TYPE_CURRENT,root)) ||
        FAILED(StringCchPrintfW(folder,ARRAYSIZE(folder),L"%ls\\Opentility-%08lx%08lx%08lx%08lx",
            root,random[0],random[1],random[2],random[3])) ||
        FAILED(StringCchPrintfW(f->path,ARRAYSIZE(f->path),L"%ls\\%ls",folder,name)) ||
        !CreateDirectoryW(folder,NULL)) return FALSE;
    StringCchCopyW(f->folder,ARRAYSIZE(f->folder),folder);
    HANDLE out=CreateFileW(f->path,GENERIC_WRITE,0,NULL,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,NULL);
    if(out==INVALID_HANDLE_VALUE) goto fail;
    f->created=TRUE;
    DWORD count=0;
    BOOL ok=WriteFile(out,bytes,length,&count,NULL) && count==length;
    CloseHandle(out);
    if(!ok) goto fail;
    f->lock=CreateFileW(f->path,GENERIC_READ,FILE_SHARE_READ,NULL,OPEN_EXISTING,
        FILE_FLAG_OPEN_REPARSE_POINT|FILE_FLAG_SEQUENTIAL_SCAN,NULL);
    if(f->lock==INVALID_HANDLE_VALUE || GetFileSize(f->lock,NULL)!=length) goto fail;

    BYTE buf[16384],digest[32];
    BCRYPT_ALG_HANDLE alg=NULL;
    BCRYPT_HASH_HANDLE hash=NULL;
    ok=BCryptOpenAlgorithmProvider(&alg,BCRYPT_SHA256_ALGORITHM,NULL,0)==0 &&
       BCryptCreateHash(alg,&hash,NULL,0,NULL,0,0)==0;
    for(DWORD offset=0; ok && offset<length;) {
        DWORD n=min((DWORD)sizeof buf,length-offset);
        ok=ReadFile(f->lock,buf,n,&count,NULL) && count==n && BCryptHashData(hash,buf,n,0)==0;
        offset+=n;
    }
    ok=ok && BCryptFinishHash(hash,digest,sizeof digest,0)==0 && !memcmp(digest,pin,sizeof digest);
    if(hash) BCryptDestroyHash(hash);
    if(alg) BCryptCloseAlgorithmProvider(alg,0);
    if(ok) return TRUE;
fail:
    bundle_release(f);
    return FALSE;
}

static const WCHAR *bundle_client(void) {
    if(!controller_dll.lock && !bundle_extract(&controller_dll,102,L"ViGEmClient.dll",client_sha256))
        return NULL;
    return controller_dll.path;
}
