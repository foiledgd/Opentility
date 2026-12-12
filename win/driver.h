#pragma once
/* Only the explicit setup command starts this UI. No elevation for keyboard
   settings, controller use, status checks, or opening the application. */
enum { BUS_IDLE=0, BUS_DONE, BUS_RESTART, BUS_CANCEL, BUS_ERROR, BUS_NO_FILE };
static HANDLE setup_worker;
static DWORD setup_state;

static DWORD WINAPI run_bus_setup(void *unused) {
    (void)unused;
    BundleFile file={0};
    if(!bundle_extract(&file,103,L"ViGEmBus_1.22.0_x64_x86_arm64.exe",bus_sha256)) return BUS_NO_FILE;
    HRESULT co=CoInitializeEx(NULL,COINIT_APARTMENTTHREADED|COINIT_DISABLE_OLE1DDE);
    DWORD result=BUS_ERROR;
    SHELLEXECUTEINFOW info={0};
    info.cbSize=sizeof info;
    info.fMask=SEE_MASK_NOCLOSEPROCESS|SEE_MASK_NOASYNC;
    info.lpVerb=L"runas";
    info.lpFile=file.path;
    info.lpDirectory=file.folder;
    info.nShow=SW_SHOWNORMAL;
    if(!ShellExecuteExW(&info)) {
        if(GetLastError()==ERROR_CANCELLED) result=BUS_CANCEL;
    } else if(info.hProcess) {
        DWORD code=0;
        if(WaitForSingleObject(info.hProcess,INFINITE)==WAIT_OBJECT_0 && GetExitCodeProcess(info.hProcess,&code)) {
            if(code==0) result=BUS_DONE;
            if(code==3010 || code==1641) result=BUS_RESTART;
            if(code==1602 || code==ERROR_CANCELLED || code==0x80070642u) result=BUS_CANCEL;
        }
        CloseHandle(info.hProcess);
    }
    if(SUCCEEDED(co)) CoUninitialize();
    bundle_release(&file);
    return result;
}

static int bus_busy(DWORD wait) {
    if(!setup_worker) return 0;
    if(WaitForSingleObject(setup_worker,wait)!=WAIT_OBJECT_0) return 1;
    if(!GetExitCodeThread(setup_worker,&setup_state)) setup_state=BUS_ERROR;
    CloseHandle(setup_worker);
    setup_worker=NULL;
    return 0;
}
static const char *driver_setup(int launch) {
    if(bus_busy(0)) return "installing";
    if(gp_mode()) return "installed";
    /* Check connectivity with a temporary client and no virtual target. */
    GpApi api={0};
    const char *error=gp_load(&api);
    void *client=error ? NULL : api.alloc();
    int allocated=client!=NULL;
    int connected=allocated && api.connect(client)==GP_SUCCESS;
    if(connected) api.disconnect(client);
    if(client) api.free(client);
    gp_unload(&api);
    if(!allocated) return "client";
    if(setup_state==BUS_RESTART) return "reboot";
    if(connected) { setup_state=BUS_IDLE; return "installed"; }
    if(setup_state==BUS_DONE) return "recheck";
    if(launch) {
        setup_worker=CreateThread(NULL,0,run_bus_setup,NULL,0,NULL);
        return setup_worker ? "installing" : "failed";
    }
    if(setup_state==BUS_CANCEL) return "cancelled";
    if(setup_state==BUS_ERROR) return "failed";
    if(setup_state==BUS_NO_FILE) return "extract";
    return "absent";
}
