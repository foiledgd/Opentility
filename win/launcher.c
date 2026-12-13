/* Portable Windows launcher. Optional user-initiated controller driver setup. */
#define WIN32_LEAN_AND_MEAN
#define UNICODE
#define _UNICODE
#include <winsock2.h>
#include <windows.h>
#include <shlobj.h>
#include <strsafe.h>
#include <stdint.h>
#include <bcrypt.h>
#include <mmsystem.h>
#include <stdio.h>
#include <string.h>

static uint64_t ticks(void) { return GetTickCount64(); }
static void socket_timeout(SOCKET fd) {
    DWORD timeout=2000;
    setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,(char *)&timeout,sizeof timeout);
}
#include <objbase.h>
#include <shellapi.h>
#include "bundle.h"
#include "gamepad.h"
#include "driver.h"
#include "update.h"
#include "http.h"

static void explain(const wchar_t *msg) {
    MessageBoxW(NULL,msg,L"Opentility", MB_OK|MB_ICONINFORMATION|MB_SETFOREGROUND);
}

static int installed_location(HKEY key,const WCHAR *expected) {
    WCHAR value[MAX_PATH]={0};
    DWORD size=sizeof value,type=0;
    return RegQueryValueExW(key,L"InstallLocation",NULL,&type,(BYTE*)value,&size)==ERROR_SUCCESS &&
        type==REG_SZ && size>=sizeof(WCHAR) && size<=sizeof value && !(size%sizeof(WCHAR)) &&
        value[size/sizeof(WCHAR)-1]==0 && !lstrcmpiW(value,expected);
}

/* An app-only update keeps the installer-owned uninstall entry accurate.
   Never create registration for portable copies or trust a registry path to
   choose a write destination. All three ownership markers must match. */
static void installed_version(void) {
    WCHAR folder[MAX_PATH],exe[MAX_PATH],expected[MAX_PATH],marker[MAX_PATH],id[80],version[40];
    DWORD n=GetModuleFileNameW(NULL,exe,ARRAYSIZE(exe));
    if(!n || n>=ARRAYSIZE(exe) ||
       FAILED(SHGetFolderPathW(NULL,CSIDL_LOCAL_APPDATA,NULL,SHGFP_TYPE_CURRENT,folder)) ||
       FAILED(StringCchCatW(folder,ARRAYSIZE(folder),L"\\Programs\\Opentility")) ||
       FAILED(StringCchPrintfW(expected,ARRAYSIZE(expected),L"%ls\\Opentility.exe",folder)) ||
       lstrcmpiW(exe,expected) ||
       FAILED(StringCchPrintfW(marker,ARRAYSIZE(marker),L"%ls\\installation.ini",folder)) ||
       !GetPrivateProfileStringW(L"Application",L"Id",L"",id,ARRAYSIZE(id),marker) ||
       lstrcmpW(id,L"Opentility.UserInstallation.v1"))return;
    HKEY own=NULL,uninstall=NULL;
    if(RegOpenKeyExW(HKEY_CURRENT_USER,L"Software\\Opentility\\Installation",0,
                     KEY_QUERY_VALUE|KEY_WOW64_64KEY,&own)!=ERROR_SUCCESS)return;
    if(!installed_location(own,folder))goto cleanup;
    if(RegOpenKeyExW(HKEY_CURRENT_USER,
        L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Opentility",0,
        KEY_QUERY_VALUE|KEY_SET_VALUE|KEY_WOW64_64KEY,&uninstall)!=ERROR_SUCCESS ||
       !installed_location(uninstall,folder))goto cleanup;
    if(SUCCEEDED(StringCchPrintfW(version,ARRAYSIZE(version),L"%u.%u.%u",
                                 update_version[0],update_version[1],update_version[2])))
        RegSetValueExW(uninstall,L"DisplayVersion",0,REG_SZ,(BYTE*)version,
                       (DWORD)((lstrlenW(version)+1)*sizeof(WCHAR)));
cleanup:
    if(uninstall)RegCloseKey(uninstall);
    RegCloseKey(own);
}

static BOOL CALLBACK activate(HWND h, LPARAM p) {
    if (!IsWindowVisible(h)) return TRUE;
    WCHAR cls[80], name[512];
    if (!GetClassNameW(h,cls,ARRAYSIZE(cls)) || lstrcmpiW(cls,L"Chrome_WidgetWin_1")) return TRUE;
    if (!GetWindowTextW(h,name,ARRAYSIZE(name)) || !wcsstr(name,L"Opentility")) return TRUE;
    if (IsIconic(h)) ShowWindowAsync(h,SW_RESTORE);
    SetForegroundWindow(h);
    *(BOOL *)p = TRUE;
    return FALSE;
}

static int launch(void) {
    const int folders[]={CSIDL_PROGRAM_FILESX86,CSIDL_PROGRAM_FILES,CSIDL_LOCAL_APPDATA};
    const WCHAR *suffixes[]={L"\\Microsoft\\Edge\\Application\\msedge.exe",
                              L"\\Google\\Chrome\\Application\\chrome.exe"};
    RECT screen={0,0,1400,920};
    SystemParametersInfoW(SPI_GETWORKAREA,0,&screen,0);
    int width=min(screen.right-screen.left-24,1480);
    int height=min(screen.bottom-screen.top-28,980);
    for (size_t b=0;b<ARRAYSIZE(suffixes);b++) {
        for (size_t i=0;i<ARRAYSIZE(folders);i++) {
            WCHAR file[MAX_PATH], cmd[MAX_PATH+180];
            if (FAILED(SHGetFolderPathW(NULL,folders[i],NULL,SHGFP_TYPE_CURRENT,file)) ||
                FAILED(StringCchCatW(file,ARRAYSIZE(file),suffixes[b])) ||
                GetFileAttributesW(file)==INVALID_FILE_ATTRIBUTES) continue;
            if (FAILED(StringCchPrintfW(cmd,ARRAYSIZE(cmd),
                    L"\"%ls\" --app=http://127.0.0.1:56868/ --window-size=%d,%d",file,width,height))) continue;
            STARTUPINFOW si={0};
            PROCESS_INFORMATION process;
            si.cb=sizeof si;
            if (CreateProcessW(file,cmd,NULL,NULL,FALSE,0,NULL,NULL,&si,&process)) {
                CloseHandle(process.hThread);
                CloseHandle(process.hProcess);
                return 1;
            }
        }
    }
    return 0;
}

static int run(HINSTANCE instance,int resume) {
    HRSRC source=FindResourceW(instance,MAKEINTRESOURCEW(101),RT_RCDATA);
    HGLOBAL data=source ? LoadResource(instance,source) : NULL;
    const char *page=data ? LockResource(data) : NULL;
    int bytes=page ? (int)SizeofResource(instance,source) : 0;
    if (bytes<=0) {
        explain(L"The embedded Opentility interface could not be opened. Download a fresh copy.");
        return 1;
    }
    SOCKET server=socket(AF_INET,SOCK_STREAM,IPPROTO_TCP);
    BOOL exclusive=TRUE;
    struct sockaddr_in local={0};
    local.sin_family=AF_INET;
    local.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
    local.sin_port=htons(X68_PORT);
    if (server==INVALID_SOCKET ||
        setsockopt(server,SOL_SOCKET,SO_EXCLUSIVEADDRUSE,(char *)&exclusive,sizeof exclusive)!=0 ||
        bind(server,(struct sockaddr *)&local,sizeof local)!=0 ||
        listen(server,12)!=0) {
        if (server!=INVALID_SOCKET) closesocket(server);
        explain(L"The local address 127.0.0.1:56868 is unavailable. Close any other Opentility window and try again.");
        return 1;
    }
    if (!init_session()) {
        closesocket(server);
        explain(L"Could not initialize the controller session.");
        return 1;
    }
    /* A verified update resumes the local server for the existing app window.
       Its readiness polling reloads that window with the new session. */
    int opened=resume || launch();
    if(opened)workspace_initialize(instance);
    int ready=opened && serve(server,page,bytes);
    ha_stop("off");
    ma_shutdown();
    gp_stop();
    closesocket(server);
    bundle_release(&controller_dll);
    bus_busy(INFINITE);
    update_wait(INFINITE);
    if (!opened) explain(L"Install Microsoft Edge or Google Chrome in its standard location, then reopen Opentility.");
    else if (!ready) explain(L"The app window could not connect. Close it and reopen Opentility using Edge or Chrome.");
    return ready ? 0 : 1;
}

/* Only this exact private command is accepted. Waiting on the inherited
   process handle cannot target or terminate another process and avoids PID
   reuse races. All other command-line arguments are rejected. */
static int resume_argument(void) {
    int count=0;
    WCHAR **values=CommandLineToArgvW(GetCommandLineW(),&count);
    if(!values)return -1;
    int result=-1;
    if(count==1)result=0;
    else if(count==3 && !lstrcmpW(values[1],L"--resume-handle")) {
        const WCHAR *p=values[2];
        uintptr_t number=0;
        size_t n=wcslen(p);
        if(n && n<=sizeof number*2) {
            size_t i=0;
            for(;i<n;i++) {
                unsigned c=(unsigned)p[i];
                unsigned digit=c>='0' && c<='9'?c-'0':c>='a' && c<='f'?c-'a'+10:16;
                if(digit>15)break;
                number=number*16+digit;
            }
            if(i==n && number && number!=(uintptr_t)INVALID_HANDLE_VALUE) {
                HANDLE parent=(HANDLE)number;
                DWORD flags=0;
                if(GetHandleInformation(parent,&flags) && (flags&HANDLE_FLAG_INHERIT) &&
                   WaitForSingleObject(parent,15000)==WAIT_OBJECT_0)result=1;
                CloseHandle(parent);
            }
        }
    }
    LocalFree(values);
    return result;
}

int WINAPI WinMain(HINSTANCE instance,HINSTANCE previous,LPSTR args,int show) {
    (void)previous; (void)args; (void)show;
    int resume=resume_argument();
    if(resume<0)return 1;
    /* Keep the shared v5 mutex while both launchers use the same loopback origin. */
    HANDLE only=CreateMutexW(NULL,FALSE,L"Local\\Attackting-window-56868-v5");
    if (!only) { explain(L"Windows could not start Opentility. Please try again."); return 1; }
    if (GetLastError()==ERROR_ALREADY_EXISTS) {
        BOOL found=FALSE;
        EnumWindows(activate,(LPARAM)&found);
        if (!found) explain(L"Another keyboard utility is using the local app window. Close older versions, wait five seconds and reopen Opentility.");
        CloseHandle(only);
        return 0;
    }
    installed_version();
    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2,2),&wsa)!=0) {
        CloseHandle(only);
        explain(L"Windows could not open its local networking service.");
        return 1;
    }
    int result=run(instance,resume);
    WSACleanup();
    CloseHandle(only);
    return result;
}
