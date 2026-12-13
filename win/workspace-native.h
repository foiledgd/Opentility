/* App-lifetime native desktop controls. Only the session-protected route can
   configure them. No input text, process list or full executable path is kept. */
#pragma once
#include "workspace-core.h"

static WorkspaceState workspace;
static int workspace_quit;
static uint64_t workspace_quit_deadline;
static int workspace_started;

#ifdef _WIN32
static HWND ws_window,ws_overlay,ws_panel,ws_profile_picker,ws_dpi_picker;
static uint32_t ws_panel_revision,ws_panel_dpi_revision;
static HBRUSH ws_panel_brush;
static NOTIFYICONDATAW ws_icon;
static UINT ws_taskbar;
static int ws_icon_added,ws_f12,ws_visible;
static uint64_t ws_paint_at;
static unsigned ws_pressed;
static const int ws_keys[]={0x57,0x41,0x53,0x44,VK_UP,VK_LEFT,VK_DOWN,VK_RIGHT,VK_SHIFT,VK_CONTROL,VK_SPACE,VK_LBUTTON,VK_RBUTTON,VK_MBUTTON,VK_XBUTTON1,VK_XBUTTON2};

static int ws_is_app(HWND h) {
    WCHAR cls[80],title[128];
    return GetClassNameW(h,cls,ARRAYSIZE(cls)) && !lstrcmpW(cls,L"Chrome_WidgetWin_1") &&
        GetWindowTextW(h,title,ARRAYSIZE(title)) &&
        (!lstrcmpW(title,L"Opentility") || !lstrcmpW(title,L"Auratility"));
}
static BOOL CALLBACK ws_focus(HWND h,LPARAM result) {
    if(!IsWindowVisible(h) || !ws_is_app(h))return TRUE;
    if(IsIconic(h))ShowWindowAsync(h,SW_RESTORE);
    SetForegroundWindow(h);*(int*)result=1;return FALSE;
}
static void ws_show(void) {int found=0;EnumWindows(ws_focus,(LPARAM)&found);}
static void ws_stop_outputs(void) {ha_stop("off");ma_stop();gp_stop();}
static void ws_native_pause(void) {ws_pause_state(&workspace);ws_stop_outputs();}
static void ws_emit(int type,int index,uint32_t revision) {
    if(!ws_event(&workspace,type,index,revision))ws_stop_outputs();
}
static void ws_add_icon(void) {
    if(!ws_window)return;
    ws_icon_added=Shell_NotifyIconW(NIM_ADD,&ws_icon)!=0;
    if(ws_icon_added){ws_icon.uVersion=NOTIFYICON_VERSION_4;Shell_NotifyIconW(NIM_SETVERSION,&ws_icon);}
}
static void ws_menu_label(const char *name,WCHAR out[WS_LABEL*2+1]) {
    WCHAR raw[WS_LABEL+1]={0};
    int n=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,name,-1,raw,ARRAYSIZE(raw));
    if(!n){StringCchCopyW(out,WS_LABEL*2+1,L"Profile");return;}
    StringCchCopyW(out,WS_LABEL*2+1,raw);
}
static void ws_panel_action(UINT command,UINT notification) {
    int live=workspace.lease && ticks()<workspace.lease,actions=live && !workspace.paused;
    if(command==100 && notification==CBN_SELCHANGE && actions && ws_panel_revision==workspace.revision){
        LRESULT index=SendMessageW(ws_profile_picker,CB_GETCURSEL,0,0);
        if(index>=0 && index<workspace.count)ws_emit(WS_EVENT_PROFILE,(int)index,ws_panel_revision);
    } else if(command==200 && notification==CBN_SELCHANGE && actions && ws_panel_dpi_revision==workspace.dpi_revision){
        LRESULT index=SendMessageW(ws_dpi_picker,CB_GETCURSEL,0,0);
        if(index>=0 && index<workspace.dpi_count)ws_emit(WS_EVENT_DPI,(int)index,ws_panel_dpi_revision);
    } else if(command==1)ws_show();
    else if(command==2 && live)ws_native_pause();
    else if(command==3 && actions){workspace.overlay.enabled=!workspace.overlay.enabled;ws_emit(WS_EVENT_OVERLAY,workspace.overlay.enabled,0);}
    else if(command==4){ws_native_pause();ws_emit(WS_EVENT_QUIT,0,0);workspace_quit_deadline=ticks()+5000;}
    else return;
    ShowWindow(ws_panel,SW_HIDE);
}
static HWND ws_control(const WCHAR *kind,const WCHAR *label,DWORD style,int x,int y,int w,int h,int id) {
    HWND control=CreateWindowExW(0,kind,label,WS_CHILD|WS_VISIBLE|WS_TABSTOP|style,x,y,w,h,ws_panel,(HMENU)(INT_PTR)id,GetModuleHandleW(NULL),NULL);
    if(control)SendMessageW(control,WM_SETFONT,(WPARAM)GetStockObject(DEFAULT_GUI_FONT),TRUE);
    return control;
}
static void ws_menu(void) {
    if(!ws_panel)return;
    int live=workspace.lease && ticks()<workspace.lease,actions=live && !workspace.paused;
    ws_panel_revision=workspace.revision;ws_panel_dpi_revision=workspace.dpi_revision;
    SendMessageW(ws_profile_picker,CB_RESETCONTENT,0,0);SendMessageW(ws_dpi_picker,CB_RESETCONTENT,0,0);
    for(int i=0;i<workspace.count;i++){
        WCHAR name[WS_LABEL*2+1];ws_menu_label(workspace.names[i],name);SendMessageW(ws_profile_picker,CB_ADDSTRING,0,(LPARAM)name);
    }
    for(int i=0;i<workspace.dpi_count;i++){
        WCHAR label[32];StringCchPrintfW(label,ARRAYSIZE(label),L"%d DPI",workspace.stages[i]);SendMessageW(ws_dpi_picker,CB_ADDSTRING,0,(LPARAM)label);
    }
    if(!workspace.count)SendMessageW(ws_profile_picker,CB_ADDSTRING,0,(LPARAM)L"No mouse profiles");
    if(!workspace.dpi_count)SendMessageW(ws_dpi_picker,CB_ADDSTRING,0,(LPARAM)L"No supported mouse connected");
    SendMessageW(ws_profile_picker,CB_SETCURSEL,workspace.active<workspace.count?(WPARAM)workspace.active:0,0);
    SendMessageW(ws_dpi_picker,CB_SETCURSEL,workspace.dpi_active<workspace.dpi_count?(WPARAM)workspace.dpi_active:0,0);
    EnableWindow(ws_profile_picker,actions && workspace.count);EnableWindow(ws_dpi_picker,actions && workspace.dpi_count);
    EnableWindow(GetDlgItem(ws_panel,2),live);EnableWindow(GetDlgItem(ws_panel,3),actions);
    SetWindowTextW(GetDlgItem(ws_panel,3),workspace.overlay.enabled?L"Hide input overlay":L"Show input overlay");
    POINT point={0};RECT work={0,0,GetSystemMetrics(SM_CXSCREEN),GetSystemMetrics(SM_CYSCREEN)};
    GetCursorPos(&point);SystemParametersInfoW(SPI_GETWORKAREA,0,&work,0);
    int x=max(work.left,min(point.x-170,work.right-340)),y=max(work.top,min(point.y-320,work.bottom-320));
    SetWindowPos(ws_panel,HWND_TOPMOST,x,y,340,320,SWP_SHOWWINDOW);SetForegroundWindow(ws_panel);SetFocus(GetDlgItem(ws_panel,1));
}
static void ws_box(HDC dc,int x,int y,int w,int h,const WCHAR *text,int pressed) {
    HBRUSH brush=CreateSolidBrush(pressed?RGB(255,212,92):RGB(36,39,43));
    HPEN pen=CreatePen(PS_SOLID,1,pressed?RGB(255,212,92):RGB(151,157,165));
    HGDIOBJ oldb=SelectObject(dc,brush),oldp=SelectObject(dc,pen);
    RoundRect(dc,x,y,x+w,y+h,6,6);SelectObject(dc,oldb);SelectObject(dc,oldp);DeleteObject(brush);DeleteObject(pen);
    if(text){RECT rect={x,y,x+w,y+h};SetTextColor(dc,pressed?RGB(20,23,26):RGB(230,232,235));DrawTextW(dc,text,-1,&rect,DT_CENTER|DT_VCENTER|DT_SINGLELINE);}
}
static void ws_draw(HDC dc,const RECT *client) {
    FillRect(dc,client,(HBRUSH)GetStockObject(BLACK_BRUSH));
    SetMapMode(dc,MM_ANISOTROPIC);SetWindowExtEx(dc,420,166,NULL);SetViewportExtEx(dc,client->right,client->bottom,NULL);
    SetBkMode(dc,TRANSPARENT);HFONT font=CreateFontW(-15,0,0,0,FW_MEDIUM,FALSE,FALSE,FALSE,DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,ANTIALIASED_QUALITY,DEFAULT_PITCH,L"Segoe UI");
    HGDIOBJ oldfont=SelectObject(dc,font);
    ws_box(dc,48,8,36,34,L"W",ws_pressed&1);ws_box(dc,8,46,36,34,L"A",ws_pressed&2);ws_box(dc,48,46,36,34,L"S",ws_pressed&4);ws_box(dc,88,46,36,34,L"D",ws_pressed&8);
    ws_box(dc,8,86,56,30,L"Shift",ws_pressed&(1<<8));ws_box(dc,68,86,56,30,L"Ctrl",ws_pressed&(1<<9));ws_box(dc,8,122,116,30,L"Space",ws_pressed&(1<<10));
    ws_box(dc,184,8,36,34,L"↑",ws_pressed&(1<<4));ws_box(dc,144,46,36,34,L"←",ws_pressed&(1<<5));ws_box(dc,184,46,36,34,L"↓",ws_pressed&(1<<6));ws_box(dc,224,46,36,34,L"→",ws_pressed&(1<<7));
    HBRUSH body=CreateSolidBrush(RGB(28,31,35));HPEN outline=CreatePen(PS_SOLID,1,RGB(151,157,165));
    HGDIOBJ oldb=SelectObject(dc,body),oldp=SelectObject(dc,outline);RoundRect(dc,300,9,406,152,72,72);SelectObject(dc,oldb);SelectObject(dc,oldp);DeleteObject(body);DeleteObject(outline);
    ws_box(dc,307,16,42,56,L"L",ws_pressed&(1<<11));ws_box(dc,356,16,42,56,L"R",ws_pressed&(1<<12));ws_box(dc,345,36,14,32,NULL,ws_pressed&(1<<13));
    ws_box(dc,291,83,15,25,L"5",ws_pressed&(1<<15));ws_box(dc,291,112,15,25,L"4",ws_pressed&(1<<14));
    SelectObject(dc,oldfont);DeleteObject(font);
}
static LRESULT CALLBACK ws_window_proc(HWND h,UINT message,WPARAM w,LPARAM l) {
    if(ws_taskbar && message==ws_taskbar && h==ws_window){ws_add_icon();return 0;}
    if(message==WM_APP+41){
        UINT event=LOWORD(l);
        if(event==WM_CONTEXTMENU || event==WM_RBUTTONUP)ws_menu();
        else if(event==NIN_SELECT || event==NIN_KEYSELECT || event==WM_LBUTTONDBLCLK)ws_show();
        return 0;
    }
    if(h==ws_panel){
        if(message==WM_COMMAND){ws_panel_action(LOWORD(w),HIWORD(w));return 0;}
        if(message==WM_ACTIVATE && LOWORD(w)==WA_INACTIVE){ShowWindow(h,SW_HIDE);return 0;}
        if(message==WM_CLOSE){ShowWindow(h,SW_HIDE);return 0;}
        if(message==WM_KEYDOWN && w==VK_ESCAPE){ShowWindow(h,SW_HIDE);return 0;}
        if(message==WM_CTLCOLORSTATIC){SetBkColor((HDC)w,RGB(30,33,37));SetTextColor((HDC)w,RGB(240,240,240));return (LRESULT)ws_panel_brush;}
        if(message==WM_ERASEBKGND){RECT rect;GetClientRect(h,&rect);FillRect((HDC)w,&rect,ws_panel_brush);return 1;}
    }
    if(h==ws_overlay){
        if(message==WM_NCHITTEST)return HTTRANSPARENT;
        if(message==WM_MOUSEACTIVATE)return MA_NOACTIVATE;
        if(message==WM_ERASEBKGND)return 1;
        if(message==WM_PAINT){
            PAINTSTRUCT paint;HDC dest=BeginPaint(h,&paint);RECT rect;GetClientRect(h,&rect);
            HDC buffer=CreateCompatibleDC(dest);HBITMAP bitmap=CreateCompatibleBitmap(dest,rect.right,rect.bottom);
            if(buffer && bitmap){HGDIOBJ old=SelectObject(buffer,bitmap);ws_draw(buffer,&rect);BitBlt(dest,0,0,rect.right,rect.bottom,buffer,0,0,SRCCOPY);SelectObject(buffer,old);}
            if(bitmap)DeleteObject(bitmap);if(buffer)DeleteDC(buffer);EndPaint(h,&paint);return 0;
        }
    }
    return DefWindowProcW(h,message,w,l);
}
static int workspace_initialize(HINSTANCE instance) {
    ws_defaults(&workspace);workspace_started=1;ws_taskbar=RegisterWindowMessageW(L"TaskbarCreated");
    WNDCLASSW cls={0};cls.lpfnWndProc=ws_window_proc;cls.hInstance=instance;cls.lpszClassName=L"Opentility.Workspace.7";
    cls.hCursor=LoadCursorW(NULL,IDC_ARROW);RegisterClassW(&cls);
    ws_window=CreateWindowExW(WS_EX_TOOLWINDOW,cls.lpszClassName,L"Opentility controls",0,0,0,0,0,NULL,NULL,instance,NULL);
    ws_overlay=CreateWindowExW(WS_EX_LAYERED|WS_EX_TRANSPARENT|WS_EX_TOPMOST|WS_EX_TOOLWINDOW|WS_EX_NOACTIVATE,cls.lpszClassName,L"Opentility input overlay",WS_POPUP,0,0,420,166,NULL,NULL,instance,NULL);
    ws_panel_brush=CreateSolidBrush(RGB(30,33,37));
    ws_panel=CreateWindowExW(WS_EX_TOOLWINDOW|WS_EX_TOPMOST|WS_EX_CONTROLPARENT,cls.lpszClassName,L"Opentility quick controls",WS_POPUP|WS_BORDER,0,0,340,320,ws_window,NULL,instance,NULL);
    if(ws_panel){
        ws_control(L"STATIC",L"OPENTILITY",0,18,12,300,22,0);
        ws_control(L"BUTTON",L"Open app",BS_PUSHBUTTON,18,42,146,32,1);
        ws_control(L"BUTTON",L"Pause all",BS_PUSHBUTTON,174,42,146,32,2);
        ws_control(L"STATIC",L"Mouse profile",0,18,88,300,20,0);
        ws_profile_picker=ws_control(L"COMBOBOX",L"",CBS_DROPDOWNLIST|WS_VSCROLL,18,112,302,200,100);
        ws_control(L"STATIC",L"DPI stage",0,18,150,300,20,0);
        ws_dpi_picker=ws_control(L"COMBOBOX",L"",CBS_DROPDOWNLIST|WS_VSCROLL,18,174,302,180,200);
        ws_control(L"BUTTON",L"Show input overlay",BS_PUSHBUTTON,18,218,302,34,3);
        ws_control(L"BUTTON",L"Exit Opentility",BS_PUSHBUTTON,18,264,302,32,4);
    }
    memset(&ws_icon,0,sizeof ws_icon);ws_icon.cbSize=sizeof ws_icon;ws_icon.hWnd=ws_window;ws_icon.uID=1;
    ws_icon.uFlags=NIF_ICON|NIF_MESSAGE|NIF_TIP|NIF_SHOWTIP;ws_icon.uCallbackMessage=WM_APP+41;
    ws_icon.hIcon=LoadIconW(instance,MAKEINTRESOURCEW(1));if(!ws_icon.hIcon)ws_icon.hIcon=LoadIconW(NULL,IDI_APPLICATION);
    StringCchCopyW(ws_icon.szTip,ARRAYSIZE(ws_icon.szTip),L"Opentility — keyboard and mouse controls");ws_add_icon();
    return ws_window && ws_overlay && ws_panel;
}
static void workspace_refresh_overlay(void) {
    if(!ws_overlay)return;
    if(!workspace.overlay.enabled || !workspace.lease || workspace.paused){if(ws_visible)ShowWindow(ws_overlay,SW_HIDE);ws_visible=0;ws_pressed=0;return;}
    RECT work={0,0,GetSystemMetrics(SM_CXSCREEN),GetSystemMetrics(SM_CYSCREEN)};
    SystemParametersInfoW(SPI_GETWORKAREA,0,&work,0);
    int width=420*workspace.overlay.scale/100,height=166*workspace.overlay.scale/100;
    width=min(width,work.right-work.left-24);height=min(height,work.bottom-work.top-24);
    int right=workspace.overlay.corner==1 || workspace.overlay.corner==3,bottom=workspace.overlay.corner>=2;
    SetLayeredWindowAttributes(ws_overlay,RGB(0,0,0),(BYTE)(workspace.overlay.opacity*255/100),LWA_COLORKEY|LWA_ALPHA);
    SetWindowPos(ws_overlay,HWND_TOPMOST,right?work.right-width-12:work.left+12,bottom?work.bottom-height-12:work.top+12,width,height,SWP_NOACTIVATE|SWP_SHOWWINDOW);
    ws_visible=1;InvalidateRect(ws_overlay,NULL,FALSE);
}
static void workspace_tick(uint64_t now,int live) {
    if(!workspace_started)return;
    if(workspace_quit_deadline && now>=workspace_quit_deadline)workspace_quit=1;
    if((!live && workspace.lease) || ws_expire(&workspace,now)){
        if(!live){ws_pause_state(&workspace);workspace.lease=0;workspace.owner[0]=0;workspace.count=workspace.dpi_count=0;}
        ws_stop_outputs();workspace_refresh_overlay();if(ws_panel)ShowWindow(ws_panel,SW_HIDE);
    }
    int down=(GetAsyncKeyState(VK_F12)&0x8000)!=0;
    if(down && !ws_f12 && workspace.lease){ws_native_pause();workspace_refresh_overlay();}ws_f12=down;
    MSG message;
    for(int i=0;i<64 && ws_window && PeekMessageW(&message,ws_window,0,0,PM_REMOVE);i++){TranslateMessage(&message);DispatchMessageW(&message);}
    for(int i=0;i<64 && ws_panel && PeekMessageW(&message,ws_panel,0,0,PM_REMOVE);i++){if(!IsDialogMessageW(ws_panel,&message)){TranslateMessage(&message);DispatchMessageW(&message);}}
    /* Dropdown listboxes can be popup windows, not descendants of the panel.
       Pump their queues explicitly; leave remap WM_HOTKEY thread messages alone. */
    HWND pickers[]={ws_profile_picker,ws_dpi_picker};
    for(unsigned p=0;p<ARRAYSIZE(pickers);p++){
        COMBOBOXINFO combo={0};combo.cbSize=sizeof combo;
        if(pickers[p] && GetComboBoxInfo(pickers[p],&combo) && combo.hwndList)
            for(int i=0;i<64 && PeekMessageW(&message,combo.hwndList,0,0,PM_REMOVE);i++){TranslateMessage(&message);DispatchMessageW(&message);}
    }
    for(int i=0;i<64 && ws_overlay && PeekMessageW(&message,ws_overlay,0,0,PM_REMOVE);i++){TranslateMessage(&message);DispatchMessageW(&message);}
    if(workspace.overlay.enabled && workspace.lease && !workspace.paused && now>=ws_paint_at){
        unsigned pressed=0;for(unsigned i=0;i<ARRAYSIZE(ws_keys);i++)if(GetAsyncKeyState(ws_keys[i])&0x8000)pressed|=1u<<i;
        if(!ws_visible)workspace_refresh_overlay();
        if(pressed!=ws_pressed){ws_pressed=pressed;InvalidateRect(ws_overlay,NULL,FALSE);}
        ws_paint_at=now+16;
    } else if(!workspace.overlay.enabled && ws_visible)workspace_refresh_overlay();
}
static void workspace_shutdown(void) {
    if(ws_icon_added)Shell_NotifyIconW(NIM_DELETE,&ws_icon);ws_icon_added=0;
    if(ws_panel)DestroyWindow(ws_panel);if(ws_overlay)DestroyWindow(ws_overlay);if(ws_window)DestroyWindow(ws_window);
    if(ws_panel_brush)DeleteObject(ws_panel_brush);ws_panel_brush=NULL;ws_panel=NULL;
    ws_overlay=ws_window=NULL;ws_visible=0;workspace_started=0;ws_defaults(&workspace);
}
static void ws_foreground(char exe[1024],DWORD *pid,int *self) {
    exe[0]=0;*pid=0;*self=0;HWND window=GetForegroundWindow();if(!window)return;
    GetWindowThreadProcessId(window,pid);*self=ws_is_app(window) || window==ws_panel;
    HANDLE process=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,*pid);if(!process)return;
    WCHAR path[32768];DWORD count=ARRAYSIZE(path);
    if(QueryFullProcessImageNameW(process,0,path,&count)){
        const WCHAR *name=wcsrchr(path,L'\\');name=name?name+1:path;
        if(wcslen(name)<=255)WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,name,-1,exe,1024,NULL,NULL);
    }CloseHandle(process);
}
#else
static void workspace_tick(uint64_t now,int live) {(void)now;(void)live;}
static void workspace_shutdown(void) {workspace_started=0;ws_defaults(&workspace);}
#endif

static int workspace_pulse(void) {return workspace_started && workspace.lease!=0;}
static int workspace_overlay_active(void) {return workspace_pulse() && workspace.overlay.enabled;}
static int workspace_ui_active(void) {
#ifdef _WIN32
    if(ws_panel && IsWindowVisible(ws_panel))return 1;
#endif
    /* Watching can apply DPI/RGB without native held output. Keep F12 taps
       observable in that mode too, rather than the ordinary 400 ms idle wait. */
    return workspace_overlay_active() || (workspace_pulse() && workspace.watch && !workspace.paused);
}
/* A late request from before Pause all must not restart native output. Status,
   stop, driver and heartbeat requests remain available while paused. */
static int workspace_start_blocked(const char *request) {
    if(!workspace.paused && !(workspace.lease && ticks()>=workspace.lease))return 0;
    for(const char *p=request;(p=strstr(p,"\r\n"))!=NULL;){
        p+=2;if(!strncmp(p,"\r\n",2))break;
        const char *value=NULL;
        if(!_strnicmp(p,"X-Actions:",10))value=p+10;
        else if(!_strnicmp(p,"X-Mouse-Actions:",16))value=p+16;
        if(value && !strncmp(value+strspn(value," \t"),"start;",6))return 1;
    }
    int values[28]={0},count=pad_parse(request,values);
    return count && (values[0]==1 || values[0]==2 || values[0]==3 || values[0]==9 || values[0]==10);
}
static int workspace_pause_response(SOCKET fd) {
    static const char body[]="{\"ok\":false,\"active\":false,\"mode\":0,\"status\":\"paused\"}";
    char head[800];int n=snprintf(head,sizeof head,"HTTP/1.1 200 OK\r\n" EXTRA_HEADERS
        "Content-Type: application/json\r\nContent-Length: %u\r\n\r\n",(unsigned)(sizeof body-1));
    if(n>0 && n<(int)sizeof head && send_bytes(fd,head,n))send_text(fd,body);
    return 0;
}
static int ws_owner_header(const char *request,char out[33]) {
    const char *found=NULL;
    for(const char *p=request;(p=strstr(p,"\r\n"))!=NULL;){
        p+=2;if(!strncmp(p,"\r\n",2))break;
        if(!_strnicmp(p,"X-Workspace-Owner:",18)){
            if(found)return 0;
            found=p+18;found+=strspn(found," \t");
        }
    }
    if(!found || strlen(found)<34 || found[32]!='\r' || found[33]!='\n')return 0;
    memcpy(out,found,32);out[32]=0;return ws_owner_valid(out);
}
static int ws_command_header(const char *request,char out[6144]) {
    const char *found=NULL;size_t length=0;
    for(const char *p=request;(p=strstr(p,"\r\n"))!=NULL;){
        p+=2;if(!strncmp(p,"\r\n",2))break;
        if(!_strnicmp(p,"X-Workspace:",12)){
            if(found)return 0;
            found=p+12;found+=strspn(found," \t");
            const char *end=strstr(found,"\r\n");if(!end)return 0;length=(size_t)(end-found);
        }
    }
    if(!found || !length || length>=6144)return 0;
    memcpy(out,found,length);out[length]=0;return 1;
}
static size_t ws_json_string(char *out,size_t size,const char *text) {
    size_t used=0;if(size<3)return 0;out[used++]='"';
    for(const unsigned char *p=(const unsigned char*)text;*p;p++){
        if(*p<32 || *p==127){if(used+6>=size)return 0;int n=snprintf(out+used,size-used,"\\u%04x",*p);used+=(size_t)n;}
        else {if(used+2>=size)return 0;if(*p=='"'||*p=='\\')out[used++]='\\';out[used++]=(char)*p;}
    }
    out[used++]='"';out[used]=0;return used;
}
static int workspace_dispatch(SOCKET fd,const char *request) {
    char command[6144],owner[33],body[4096],head[512],exe[1024]={0},quoted[2048];WorkspaceCommand parsed;
    int ok=ws_command_header(request,command)&&ws_owner_header(request,owner)&&ws_parse(command,&parsed),self=0,available=0,tray=0;unsigned long pid=0;
    const char *status="invalid";
#ifdef _WIN32
    available=workspace_started && ws_window && ws_overlay;tray=ws_icon_added;
    if(ok && available){
        uint64_t now=ticks();
        if(ws_expire(&workspace,now)){ws_stop_outputs();workspace_refresh_overlay();}
        int authorized=ws_authorize(&workspace,owner,parsed.kind==WS_CLAIM,now);
        ok=authorized==1 && ws_apply(&workspace,&parsed,now);
        status=authorized<0?"busy":!authorized?"expired":ok?"ready":workspace.paused?"paused":"invalid";
        if(ok && (parsed.kind==WS_PAUSE || parsed.kind==WS_STOP))ws_stop_outputs();
        if(ok && parsed.kind==WS_QUIT){ws_native_pause();workspace_quit=1;}
        if(ok && parsed.kind==WS_SHOW)ws_show();
        if(ok)workspace_refresh_overlay();
        if(ok && ((workspace.watch && !workspace.paused) || parsed.kind==WS_FOREGROUND)){
            DWORD process=0;ws_foreground(exe,&process,&self);pid=process;
        }
    }else ok=0;
#else
    (void)parsed;ok=0;
#endif
    if(!ws_json_string(quoted,sizeof quoted,exe))memcpy(quoted,"\"\"",3);
    int n=snprintf(body,sizeof body,"{\"ok\":%s,\"status\":\"%s\",\"available\":%s,\"tray\":%s,\"foreground\":{\"exe\":%s,\"pid\":%lu,\"self\":%s},\"overlay\":{\"enabled\":%s,\"scale\":%d,\"opacity\":%d,\"corner\":%d},\"paused\":%s,\"watching\":%s,\"quitRequested\":%s,\"latestSeq\":%u,\"events\":[",ok?"true":"false",status,available?"true":"false",tray?"true":"false",quoted,pid,self?"true":"false",workspace.overlay.enabled?"true":"false",workspace.overlay.scale,workspace.overlay.opacity,workspace.overlay.corner,workspace.paused?"true":"false",workspace.watch?"true":"false",workspace_quit_deadline?"true":"false",workspace.sequence);
    static const char *types[]={"invalid","profile","dpi","pause","overlay","quit"};
    for(int i=0;ok && i<workspace.event_count && n>0 && n<(int)sizeof body;i++){
        WorkspaceEvent *event=&workspace.events[i];int wrote=snprintf(body+n,sizeof body-(size_t)n,"%s{\"seq\":%u,\"type\":\"%s\",\"index\":%d,\"revision\":%u}",i?",":"",event->seq,types[event->type],event->index,event->revision);if(wrote<0){n=-1;break;}n+=wrote;
    }
    if(n<0 || n+3>=(int)sizeof body)return 0;
    memcpy(body+n,"]}",3);n+=2;
    int h=snprintf(head,sizeof head,"HTTP/1.1 200 OK\r\n" EXTRA_HEADERS "Content-Type: application/json\r\nContent-Length: %d\r\n\r\n",n);
    if(h>0 && h<(int)sizeof head && send_bytes(fd,head,h))send_bytes(fd,body,n);
    return 0;
}
