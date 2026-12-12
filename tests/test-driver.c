/* Compile on Linux for deterministic tests of the real setup state machine.
   All shell, driver and Windows calls use in-memory fixtures. */
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <wchar.h>
#include <string.h>
#define ATTACKTING_PAD_TEST
#define main adapter_tests
#include "test-gamepad.c"
#undef main

typedef unsigned long DWORD;
typedef int HRESULT;
typedef void *HANDLE;
typedef struct { wchar_t path[80],folder[80]; } BundleFile;
typedef struct {
    DWORD cbSize,fMask;
    const wchar_t *lpVerb,*lpFile,*lpDirectory;
    int nShow;
    HANDLE hProcess;
} SHELLEXECUTEINFOW;
#define WINAPI
#define COINIT_APARTMENTTHREADED 1
#define COINIT_DISABLE_OLE1DDE 2
#define SEE_MASK_NOCLOSEPROCESS 4
#define SEE_MASK_NOASYNC 8
#define SW_SHOWNORMAL 1
#define ERROR_CANCELLED 1223
#define WAIT_OBJECT_0 0
#define INFINITE (~0ul)
#define SUCCEEDED(x) ((x)>=0)
static int extracted,launched,closed,deny_uac,allow_extract,allow_thread,finished;
static DWORD process_status,worker_result;
static int worker,process,bus_sha256[32];
static int CoInitializeEx(void *p,int flags){assert(!p && flags==3);return 0;}
static void CoUninitialize(void){}
static int bundle_extract(BundleFile *f,int id,const wchar_t *name,const int *pin){
    assert(id==103 && pin==bus_sha256);
    assert(!wcscmp(name,L"ViGEmBus_1.22.0_x64_x86_arm64.exe"));
    if(!allow_extract)return 0;
    wcscpy(f->path,name); wcscpy(f->folder,L"temporary");
    extracted++;
    return 1;
}
static void bundle_release(BundleFile *f){(void)f;extracted--;}
static int ShellExecuteExW(SHELLEXECUTEINFOW *x){
    assert(x->cbSize==sizeof *x && x->fMask==12 && x->nShow==SW_SHOWNORMAL);
    assert(!wcscmp(x->lpVerb,L"runas") && !wcscmp(x->lpDirectory,L"temporary"));
    assert(!wcscmp(x->lpFile,L"ViGEmBus_1.22.0_x64_x86_arm64.exe"));
    assert(extracted==1);
    launched++;
    if(deny_uac)return 0;
    x->hProcess=&process;return 1;
}
static DWORD GetLastError(void){return ERROR_CANCELLED;}
static int GetExitCodeProcess(HANDLE h,DWORD *p){assert(h==&process);*p=process_status;return 1;}
static int GetExitCodeThread(HANDLE h,DWORD *p){assert(h==&worker);*p=worker_result;return 1;}
static int WaitForSingleObject(HANDLE h,DWORD ms){return h==&worker && !ms && !finished ? 1:WAIT_OBJECT_0;}
static void CloseHandle(HANDLE h){assert(h==&worker || h==&process);closed++;}
static HANDLE CreateThread(void *a,int b,DWORD (*fn)(void *),void *c,int d,void *e){
    assert(!a && !b && !c && !d && !e);
    if(!allow_thread)return NULL;
    worker_result=fn(NULL);return &worker;
}
#include "../win/driver.h"
static void check_status(int launch,const char *status){
    const char *result=driver_setup(launch);
    assert(!strcmp(result,status));
    assert(!loaded && !allocated && !online && !reserved && !present);
    assert(!extracted);
}
int main(void){
    fault=OK;
    check_status(0,"installed");
    check_status(1,"installed");
    assert(gp_start(GP_ANALOG,NULL,0));
    assert(!strcmp(driver_setup(1),"installed") && gp_mode()==GP_ANALOG);
    gp_stop();
    fault=ALLOC;check_status(1,"client");
    fault=MISSING;check_status(1,"client");
    fault=CONNECT;
    check_status(0,"absent");check_status(1,"failed");
    allow_thread=1;
    check_status(1,"installing");
    finished=1;check_status(0,"extract");
    assert(!launched);
    allow_extract=deny_uac=1;
    finished=0;
    check_status(1,"installing");
    check_status(1,"installing");
    check_status(0,"installing");
    assert(launched==1);
    finished=1;check_status(0,"cancelled");deny_uac=0;
    process_status=1602;check_status(1,"installing");check_status(0,"cancelled");
    process_status=1603;check_status(1,"installing");check_status(0,"failed");
    process_status=0;check_status(1,"installing");check_status(0,"recheck");
    fault=OK;check_status(0,"installed");
    fault=CONNECT;process_status=3010;check_status(1,"installing");check_status(0,"reboot");
    assert(launched==5 && !setup_worker && closed==10);
    puts("Driver setup, duplicate prevention, setup errors, cancellation, reconnect and restart passed");
    return 0;
}
