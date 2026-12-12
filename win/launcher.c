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

static int run(HINSTANCE instance) {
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
    int opened=launch();
    int ready=opened && serve(server,page,bytes);
    ha_stop("off");
    gp_stop();
    closesocket(server);
    bundle_release(&controller_dll);
    bus_busy(INFINITE);
    update_wait(INFINITE);
    if (!opened) explain(L"Install Microsoft Edge or Google Chrome in its standard location, then reopen Opentility.");
    else if (!ready) explain(L"The app window could not connect. Close it and reopen Opentility using Edge or Chrome.");
    return ready ? 0 : 1;
}

int WINAPI WinMain(HINSTANCE instance,HINSTANCE previous,LPSTR args,int show) {
    (void)previous; (void)args; (void)show;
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
    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2,2),&wsa)!=0) {
        CloseHandle(only);
        explain(L"Windows could not open its local networking service.");
        return 1;
    }
    int result=run(instance);
    WSACleanup();
    CloseHandle(only);
    return result;
}
