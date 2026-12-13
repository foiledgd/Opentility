/* Explicit, leased Windows mouse remaps. Only middle/X1/X2 are intercepted.
   A dedicated message thread owns the hook and input state: loopback network
   waits never run in the low-level callback. See MOUSE-REMAPPING.md. */
#pragma once

enum { MA_OFF, MA_ACTIVE, MA_INVALID, MA_BLOCKED, MA_F12, MA_EXPIRED, MA_CONFLICT, MA_HOLD };
enum { MA_START=1, MA_STOP, MA_PING, MA_QUIT, MA_LEASE=6000, MA_MAX_HOLD=6000 };
typedef struct { int source,kind,code,mods,target,down,held; uint64_t since; } MouseBinding;
static const char *ma_status_names[]={"off","active","invalid","blocked","f12","expired","conflict","hold"};
static MouseBinding ma_rows[3];
static int ma_count;
static HHOOK ma_hook;
static uint64_t ma_heartbeat;
static volatile LONG ma_published;
static volatile LONG ma_cancel;

static int ma_active(void) { return InterlockedCompareExchange(&ma_published,0,0)==MA_ACTIVE; }
static void ma_publish(int status) { InterlockedExchange(&ma_published,status); }
static int ma_key_allowed(int code) {
    return (code>=4 && code<=68) || (code>=73 && code<=101) || (code>=104 && code<=115);
}
static int ma_media_allowed(int code) {
    return code==205 || code==233 || code==234 || code==226 || code==181 || code==182 || code==183;
}
static int ma_parse(const char *p,MouseBinding *rows) {
    if(strncmp(p,"start;",6))return 0;
    p+=5; int n=0;
    while(*p==';') {
        if(n==3)return 0;
        MouseBinding *r=&rows[n++]; ++p;
        if(!ha_number(&p,1,4,&r->source) || (r->source!=1 && r->source!=3 && r->source!=4) || *p++!=',')return 0;
        if(!*p || p[1]!=',')return 0;
        r->kind=*p; p+=2;
        if(r->kind=='k') {
            if(!ha_number(&p,0,7,&r->mods) || *p++!=',' || !ha_number(&p,4,115,&r->code) ||
               !ma_key_allowed(r->code) || !(r->target=ha_vk(r->code)))return 0;
        } else if(r->kind=='c') {
            if(!ha_number(&p,1,234,&r->code) || !ma_media_allowed(r->code) || !(r->target=ha_consumer(r->code)))return 0;
        } else return 0;
        for(int i=0;i<n-1;++i)if(rows[i].source==r->source || rows[i].target==r->target)return 0;
    }
    return !strncmp(p,"\r\n",2)?n:0;
}

/* All functions below through ma_execute run only on the hook thread. */
static int ma_release(MouseBinding *r) {
    int ok=1;
    if(r->held) {
        INPUT e={0}; ha_key(&e,r->target,1);
        if(r->code==88)e.ki.dwFlags|=KEYEVENTF_EXTENDEDKEY;
        ok=SendInput(1,&e,sizeof e)==1 || SendInput(1,&e,sizeof e)==1;
    }
    r->held=r->down=0;
    return ok;
}
static void ma_end(int status) {
    ma_publish(status);
    if(ma_hook){UnhookWindowsHookEx(ma_hook);ma_hook=NULL;}
    int released=1;
    for(int i=0;i<ma_count;++i)if(!ma_release(&ma_rows[i]))released=0;
    ma_count=0; ma_heartbeat=0;
    memset(ma_rows,0,sizeof ma_rows);
    if(!released)ma_publish(MA_BLOCKED);
}
static int ma_check(uint64_t now) {
    if(!ma_count)return 0;
    if(InterlockedCompareExchange(&ma_cancel,0,0)){ma_end(MA_BLOCKED);return 0;}
    if(GetAsyncKeyState(VK_F12)<0){ma_end(MA_F12);return 0;}
    if(now-ma_heartbeat>=MA_LEASE){ma_end(MA_EXPIRED);return 0;}
    for(int i=0;i<ma_count;++i)
        if(ma_rows[i].held && now-ma_rows[i].since>=MA_MAX_HOLD){ma_end(MA_HOLD);return 0;}
    return 1;
}
static int ma_press(MouseBinding *r,uint64_t now) {
    INPUT events[8]={0}; UINT n=0;
    if(GetAsyncKeyState(r->target)<0)return 0;
    /* Plain keys follow the button. Chords and media are complete taps, so
       holding Copy cannot leave Ctrl pressed in another application. */
    if(r->kind=='k' && !r->mods) {
        ha_key(&events[n++],r->target,0);
        if(r->code==88)events[0].ki.dwFlags|=KEYEVENTF_EXTENDEDKEY;
        r->held=1;
    } else {
        const int mods[]={VK_CONTROL,VK_SHIFT,VK_MENU};
        int acquired=0;
        for(int i=0;i<3;++i)if((r->mods&(1<<i)) && GetAsyncKeyState(mods[i])>=0) {
            ha_key(&events[n++],mods[i],0); acquired|=1<<i;
        }
        ha_key(&events[n++],r->target,0);ha_key(&events[n++],r->target,1);
        if(r->code==88){events[n-2].ki.dwFlags|=KEYEVENTF_EXTENDEDKEY;events[n-1].ki.dwFlags|=KEYEVENTF_EXTENDEDKEY;}
        for(int i=2;i>=0;--i)if(acquired&(1<<i))ha_key(&events[n++],mods[i],1);
    }
    UINT sent=SendInput(n,events,sizeof(INPUT));
    if(sent!=n) {
        if(!sent)r->held=0;
        for(UINT i=sent;i<n;++i)if(events[i].ki.dwFlags&KEYEVENTF_KEYUP)SendInput(1,&events[i],sizeof(INPUT));
        /* Release a possible partially accepted plain key, then stop. */
        ma_end(MA_BLOCKED); return 0;
    }
    r->down=1;r->since=now;return 1;
}
static LRESULT CALLBACK ma_callback(int code,WPARAM message,LPARAM param) {
    if(code<0 || !param)return CallNextHookEx(ma_hook,code,message,param);
    const MSLLHOOKSTRUCT *event=(const MSLLHOOKSTRUCT*)param;
    if(event->flags&(LLMHF_INJECTED|LLMHF_LOWER_IL_INJECTED))return CallNextHookEx(ma_hook,code,message,param);
    int source=message==WM_MBUTTONDOWN || message==WM_MBUTTONUP ? 1 :
        message==WM_XBUTTONDOWN || message==WM_XBUTTONUP ?
            HIWORD(event->mouseData)==XBUTTON1?3:HIWORD(event->mouseData)==XBUTTON2?4:0 : 0;
    if(!source || !ma_check(ticks()))return CallNextHookEx(ma_hook,code,message,param);
    int down=message==WM_MBUTTONDOWN || message==WM_XBUTTONDOWN;
    for(int i=0;i<ma_count;++i)if(ma_rows[i].source==source) {
        MouseBinding *r=&ma_rows[i];
        if(down) {
            if(r->down || ma_press(r,ticks()))return 1;
        } else if(r->down) {if(!ma_release(r))ma_end(MA_BLOCKED);return 1;}
        break;
    }
    return CallNextHookEx(ma_hook,code,message,param);
}
static int ma_execute(int command,const MouseBinding *rows,int count,uint64_t now) {
    if(command==MA_STOP || command==MA_QUIT){ma_end(MA_OFF);return InterlockedCompareExchange(&ma_published,0,0)==MA_OFF;}
    if(command==MA_PING) {if(!ma_check(now))return 0;ma_heartbeat=now;return 1;}
    if(command!=MA_START || count<1 || count>3){ma_end(MA_INVALID);return 0;}
    ma_end(MA_OFF);
    if(GetAsyncKeyState(VK_F12)<0){ma_end(MA_F12);return 0;}
    /* Never arm halfway through a physical click: its release must reach the
       program that received the original press. */
    if(GetAsyncKeyState(VK_MBUTTON)<0 || GetAsyncKeyState(VK_XBUTTON1)<0 || GetAsyncKeyState(VK_XBUTTON2)<0) {
        ma_end(MA_CONFLICT);return 0;
    }
    memcpy(ma_rows,rows,(size_t)count*sizeof *rows);
    ma_count=count;ma_heartbeat=now;
    ma_hook=SetWindowsHookExW(WH_MOUSE_LL,ma_callback,GetModuleHandleW(NULL),0);
    if(!ma_hook){ma_end(MA_BLOCKED);return 0;}
    if(InterlockedCompareExchange(&ma_cancel,0,0)){ma_end(MA_BLOCKED);return 0;}
    ma_publish(MA_ACTIVE);return 1;
}

#ifndef OPENTILITY_MOUSE_TEST
static HANDLE ma_thread,ma_request_event,ma_reply_event;
static CRITICAL_SECTION ma_mailbox_lock;
static int ma_mailbox_ready,ma_command,ma_pending_count,ma_result,ma_failed;
static MouseBinding ma_pending[3];
static DWORD WINAPI ma_worker(LPVOID unused) {
    (void)unused;
    for(;;) {
        DWORD result=MsgWaitForMultipleObjects(1,&ma_request_event,FALSE,10,QS_ALLINPUT);
        if(result==WAIT_FAILED){ma_end(MA_BLOCKED);break;}
        if(InterlockedCompareExchange(&ma_cancel,0,0))ma_end(MA_BLOCKED);
        if(result==WAIT_OBJECT_0) {
            MouseBinding rows[3];int command,count;
            EnterCriticalSection(&ma_mailbox_lock);
            command=ma_command;count=ma_pending_count;memcpy(rows,ma_pending,sizeof rows);
            LeaveCriticalSection(&ma_mailbox_lock);
            int ok=0;
            if(command==MA_QUIT || !InterlockedCompareExchange(&ma_cancel,0,0))
                ok=ma_execute(command,rows,count,ticks());
            EnterCriticalSection(&ma_mailbox_lock);ma_result=ok;LeaveCriticalSection(&ma_mailbox_lock);
            SetEvent(ma_reply_event);
            if(command==MA_QUIT)break;
        }
        MSG msg;
        for(int i=0;i<256 && PeekMessageW(&msg,NULL,0,0,PM_REMOVE);++i) {
            TranslateMessage(&msg);DispatchMessageW(&msg);
        }
        ma_check(ticks());
    }
    ma_end(MA_OFF);return 0;
}
static int ma_initialize(void) {
    if(ma_thread)return !ma_failed;
    InitializeCriticalSection(&ma_mailbox_lock);ma_mailbox_ready=1;
    ma_request_event=CreateEventW(NULL,FALSE,FALSE,NULL);
    ma_reply_event=CreateEventW(NULL,FALSE,FALSE,NULL);
    if(ma_request_event && ma_reply_event)ma_thread=CreateThread(NULL,0,ma_worker,NULL,0,NULL);
    if(ma_thread)return 1;
    if(ma_request_event)CloseHandle(ma_request_event);
    if(ma_reply_event)CloseHandle(ma_reply_event);
    ma_request_event=ma_reply_event=NULL;
    DeleteCriticalSection(&ma_mailbox_lock);ma_mailbox_ready=0;
    ma_publish(MA_BLOCKED);return 0;
}
static int ma_request(int command,const MouseBinding *rows,int count) {
    if(!ma_thread && command!=MA_START){ma_publish(MA_OFF);return command==MA_STOP;}
    if(!ma_initialize())return 0;
    ResetEvent(ma_reply_event);
    EnterCriticalSection(&ma_mailbox_lock);
    ma_command=command;ma_pending_count=count;ma_result=0;
    memset(ma_pending,0,sizeof ma_pending);if(rows)memcpy(ma_pending,rows,(size_t)count*sizeof *rows);
    LeaveCriticalSection(&ma_mailbox_lock);
    SetEvent(ma_request_event);
    if(WaitForSingleObject(ma_reply_event,300)!=WAIT_OBJECT_0) {
        /* Fail closed permanently for this process. A delayed START cannot
           arm after the browser was told it failed. The hook thread checks
           cancellation before every command and at least every10ms. */
        ma_failed=1;InterlockedExchange(&ma_cancel,1);ma_publish(MA_BLOCKED);SetEvent(ma_request_event);return 0;
    }
    EnterCriticalSection(&ma_mailbox_lock);int result=ma_result;LeaveCriticalSection(&ma_mailbox_lock);
    return result;
}
static void ma_shutdown(void) {
    if(ma_thread) {
        InterlockedExchange(&ma_cancel,1);
        EnterCriticalSection(&ma_mailbox_lock);ma_command=MA_QUIT;LeaveCriticalSection(&ma_mailbox_lock);
        SetEvent(ma_request_event);
        /* On an unexpected OS wait failure, retain the mailbox/handles until
           process exit; never free memory a delayed hook thread could use. */
        if(WaitForSingleObject(ma_thread,2000)!=WAIT_OBJECT_0)return;
        CloseHandle(ma_thread);
        ma_thread=NULL;CloseHandle(ma_request_event);CloseHandle(ma_reply_event);
        ma_request_event=ma_reply_event=NULL;
    }
    if(ma_mailbox_ready){DeleteCriticalSection(&ma_mailbox_lock);ma_mailbox_ready=0;}
}
#else
static int ma_request(int command,const MouseBinding *rows,int count) {return ma_execute(command,rows,count,ticks());}
static void ma_shutdown(void) {ma_end(MA_OFF);}
#endif

static int ma_stop(void) {
    if(InterlockedCompareExchange(&ma_cancel,0,0))return 0;
    return !ma_active() || ma_request(MA_STOP,NULL,0);
}
static int ma_dispatch(SOCKET fd,const char *request) {
    const char *value=NULL;
    for(const char *p=request;(p=strstr(p,"\r\n"))!=NULL;) {
        p+=2;if(!strncmp(p,"\r\n",2))break;
        if(!_strnicmp(p,"X-Mouse-Actions:",16)) {
            if(value){value=NULL;break;}value=p+16;value+=strspn(value," \t");
        }
    }
    int ok=0;
    if(value && !strncmp(value,"stop\r\n",6))ok=ma_request(MA_STOP,NULL,0);
    else if(value && !strncmp(value,"ping\r\n",6))ok=ma_request(MA_PING,NULL,0);
    else {
        MouseBinding rows[3]={0};int count=value?ma_parse(value,rows):0;
        int live=0;for(int i=0;i<MAX_CLIENTS;++i)if(clients[i].stream && clients[i].fd!=INVALID_SOCKET)live=1;
        if(count && live && !ha_count)ok=ma_request(MA_START,rows,count);
        else {ma_request(MA_STOP,NULL,0);ma_publish(!count?MA_INVALID:ha_count?MA_CONFLICT:MA_BLOCKED);}
    }
    LONG status=InterlockedCompareExchange(&ma_published,0,0);
    if(status<0 || status>MA_HOLD)status=MA_BLOCKED;
    char body[120],head[800];
    int n=snprintf(body,sizeof body,"{\"ok\":%s,\"active\":%s,\"status\":\"%s\"}",ok?"true":"false",status==MA_ACTIVE?"true":"false",ma_status_names[status]);
    int len=snprintf(head,sizeof head,"HTTP/1.1 200 OK\r\n" EXTRA_HEADERS "Content-Type: application/json\r\nContent-Length: %d\r\n\r\n%s",n,body);
    if(n>0 && n<(int)sizeof body && len>0 && len<(int)sizeof head)send_bytes(fd,head,len);
    return 0;
}
