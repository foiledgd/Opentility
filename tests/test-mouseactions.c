/* Compile from desktop/: cc -std=c11 -O2 -Wall -Wextra -Werror
   tests/test-mouseactions.c -lm -o /tmp/test-mouseactions */
#define ATTACKTING_UPDATE_TEST
#include "test-bridge.c"

static void endpoint(const char *command,const char *token,const char *origin,const char *other,const char *expected) {
    int pair[2];assert(socketpair(AF_UNIX,SOCK_STREAM,0,pair)==0);
    X68Client c={.fd=pair[0]};
    snprintf(c.buffer,sizeof c.buffer,"POST /mouse-actions HTTP/1.1\r\nHost: " X68_HOST
        "\r\nOrigin: %s\r\nContent-Length: 0\r\nSec-Fetch-Site: same-origin\r\nX-Attackting: %s\r\n"
        "X-Mouse-Actions: %s\r\n%s\r\n",origin,token,command,other);
    assert(!route(&c,NULL,0));close(pair[0]);
    char answer[2048]={0};assert(read(pair[1],answer,sizeof answer-1)>0);close(pair[1]);
    if(!strstr(answer,expected)){fprintf(stderr,"%s -> %s (wanted %s)\n",command,answer,expected);abort();}
}
static void post(const char *command,const char *expected){endpoint(command,gp_token,X68_ORIGIN,"",expected);}
static int edge(int source,int down,DWORD flags) {
    MSLLHOOKSTRUCT event={.mouseData=(DWORD)(source==3?XBUTTON1:source==4?XBUTTON2:0)<<16,.flags=flags};
    return (int)ma_callback(0,source==1?(down?WM_MBUTTONDOWN:WM_MBUTTONUP):(down?WM_XBUTTONDOWN:WM_XBUTTONUP),(LPARAM)&event);
}
int main(void) {
    assert(init_session());
    post("start;3,k,1,6","\"blocked\"");
    int life[2];assert(socketpair(AF_UNIX,SOCK_STREAM,0,life)==0);
    clients[0]=(X68Client){.fd=life[0],.stream=1};
    endpoint("start;3,k,1,6","bad",X68_ORIGIN,"","404");
    endpoint("start;3,k,1,6",gp_token,"https://elsewhere.example","","404");
    endpoint("start;3,k,1,6",gp_token,X68_ORIGIN,"Content-Length: 0\r\n","404");
    endpoint("start;3,k,1,6",gp_token,X68_ORIGIN,"Transfer-Encoding: chunked\r\n","404");
    endpoint("start;3,k,1,6",gp_token,X68_ORIGIN,"x-mouse-actions: ping\r\n","\"invalid\"");
    assert(!ma_active() && !host_sent && !mouse_hook_installed);
    const char *bad[]={"", "start", "start;", "start;0,k,0,4", "start;2,k,0,4", "start;5,k,0,4",
        "start;3,k,8,4", "start;3,k,0,69", "start;3,k,0,70", "start;3,k,0,102", "start;3,k,0,116",
        "start;3,t,0041", "start;3,c,999", "start;3,c,205;3,k,0,44", "start;3,k,0,44;4,k,1,44",
        "start;03,k,0,4", "start;3,k,0,004", "start;3,k,0,-4", "start;3,k,0,4;", "start;3,k,0,4 extra"};
    for(size_t i=0;i<sizeof bad/sizeof *bad;++i)post(bad[i],"\"invalid\"");
    const char *complete="start;1,k,0,44;3,k,1,6;4,c,205\r\n";
    for(size_t i=0;i<strlen(complete);++i){MouseBinding rows[3]={0};char *cut=strndup(complete,i);assert(!ma_parse(cut,rows));free(cut);}
    puts("Authenticated route, malformed commands, bounded parser and reserved buttons passed");

    post("start;1,k,0,44;3,k,1,6;4,c,205","\"active\":true");
    assert(ma_count==3 && mouse_hook_installed);
    assert(!edge(3,1,LLMHF_INJECTED) && !edge(3,1,LLMHF_LOWER_IL_INJECTED) && !host_sent);
    MSLLHOOKSTRUCT event={0};
    assert(!ma_callback(0,WM_LBUTTONDOWN,(LPARAM)&event));
    assert(!ma_callback(0,WM_RBUTTONDOWN,(LPARAM)&event));
    assert(!ma_callback(-1,WM_MBUTTONDOWN,(LPARAM)&event));
    assert(edge(3,1,0) && host_size==4 && host_packet[0].ki.wVk==VK_CONTROL && host_packet[1].ki.wVk=='C');
    assert(host_packet[2].ki.dwFlags&KEYEVENTF_KEYUP);
    assert(host_packet[3].ki.wVk==VK_CONTROL && host_packet[3].ki.dwFlags&KEYEVENTF_KEYUP);
    int sends=host_sent;assert(edge(3,1,0) && host_sent==sends);assert(edge(3,0,0));
    simulated[VK_CONTROL]=1;assert(edge(3,1,0));assert(host_size==2 && host_packet[0].ki.wVk=='C');
    assert(edge(3,0,0));simulated[VK_CONTROL]=0;
    assert(edge(4,1,0) && host_size==2 && host_packet[0].ki.wVk==0xb3);assert(edge(4,0,0));
    assert(edge(1,1,0) && host_size==1 && host_packet[0].ki.wVk==32 && !(host_packet[0].ki.dwFlags&KEYEVENTF_KEYUP));
    assert(edge(1,0,0) && host_size==1 && host_packet[0].ki.dwFlags&KEYEVENTF_KEYUP);
    simulated[32]=1;sends=host_sent;assert(!edge(1,1,0) && host_sent==sends && !edge(1,0,0));simulated[32]=0;
    puts("Plain-key hold, chord/media taps, physical modifiers, injected edges and untouched primary clicks passed");

    assert(edge(1,1,0));post("stop","\"off\"");
    assert(!ma_active() && !mouse_hook_installed && host_packet[0].ki.dwFlags&KEYEVENTF_KEYUP);
    post("start;1,k,0,44","\"active\":true");assert(edge(1,1,0));
    simulated[VK_F12]=1;assert(!ma_check(ticks()));assert(ma_published==MA_F12 && !mouse_hook_installed);simulated[VK_F12]=0;
    post("start;1,k,0,44","\"active\":true");assert(edge(1,1,0));
    uint64_t before=ma_heartbeat;assert(!ma_check(before+MA_LEASE));assert(ma_published==MA_EXPIRED && !mouse_hook_installed);
    post("start;1,k,0,44","\"active\":true");assert(edge(1,1,0));
    ma_rows[0].since=ticks()-MA_MAX_HOLD;assert(!ma_check(ticks()));assert(ma_published==MA_HOLD);
    post("start;1,k,0,44","\"active\":true");post("ping","\"active\":true");
    InterlockedExchange(&ma_cancel,1);assert(!ma_check(ticks()));assert(!ma_active());InterlockedExchange(&ma_cancel,0);
    simulated[VK_XBUTTON1]=1;post("start;3,k,0,44","\"conflict\"");simulated[VK_XBUTTON1]=0;
    mouse_hook_fail=1;post("start;3,k,0,44","\"blocked\"");mouse_hook_fail=0;
    post("start;3,k,0,44","\"active\":true");host_refuse=1;assert(!edge(3,1,0));host_refuse=0;
    assert(!ma_active() && ma_published==MA_BLOCKED && !mouse_hook_installed);
    ha_count=1;post("start;3,k,0,44","\"conflict\"");ha_count=0;
    post("start;3,k,0,44","\"active\":true");ma_shutdown();
    assert(!ma_active() && !mouse_hook_installed);
    close(life[0]);close(life[1]);
    puts("Stop, expiry, F12, hold limit, cancellation, hook failure, injection failure and shutdown passed");
}
