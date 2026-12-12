/* Linux simulation of the real launcher parser, lease, registrations and
   generated Win32 packets. No actual system input or hardware access.
   cc -O2 -std=c11 -Wall -Wextra -Werror tests/test-hostactions.c -lm -o /tmp/test-hostactions
   /tmp/test-hostactions */
#define ATTACKTING_UPDATE_TEST
#include "test-bridge.c"

static void endpoint(const char *command,const char *token,const char *origin,
                     const char *other,const char *expected) {
    int sockets[2]; assert(socketpair(AF_UNIX,SOCK_STREAM,0,sockets)==0);
    X68Client c={.fd=sockets[0]};
    snprintf(c.buffer,sizeof c.buffer,
        "POST /actions HTTP/1.1\r\nHost: " X68_HOST "\r\nOrigin: %s\r\n"
        "Content-Length: 0\r\nSec-Fetch-Site: same-origin\r\nX-Attackting: %s\r\n"
        "X-Actions: %s\r\n%s\r\n",origin,token,command,other);
    assert(route(&c,NULL,0)==0);
    close(sockets[0]);
    char answer[2048]={0};
    assert(read(sockets[1],answer,sizeof answer-1)>0);
    close(sockets[1]);
    assert(strstr(answer,expected));
}
static void post(const char *cmd,const char *result) {
    endpoint(cmd,gp_token,X68_ORIGIN,"",result);
}
static void trigger(int i,uint64_t when) {
    int id=HA_FIRST+i;
    assert(host_reg[id]);
    host_queue=(MSG){WM_HOTKEY,(UINT)id,(DWORD)host_reg[id]<<16,(DWORD)when};
}
static void pressed(int i,uint64_t when) {
    trigger(i,when);
    ha_tick(when);
}
static void stopped(const char *reason) {
    assert(!ha_count && !strcmp(reason,ha_status));
    for (int i=0; i<HA_COUNT; ++i) assert(!host_reg[HA_FIRST+i]);
}
static void reject_bad_input(void) {
    const char *invalid[]={
        "", "start", "start;", "start;;4,t,2605", "start;4,t,2605;", "start;4,x,1",
        "start;4,b,-1", "start;4,b,6", "start;4,b,05", "start;4,b,1,1",
        "start;4,o,0", "start;4,o,13", "start;4,k,16,7", "start;4,k,0,69",
        "start;4,k,0,232", "start;4,k,0,0", "start;4,k,0,4", "start;4,k,1,6;6,b,3",
        "start;4,s,1,0;4,s,0,1", "start;4,m,0,0", "start;4,m,65,0", "start;4,v,0,-65",
        "start;4,s,9,0", "start;4,s,0,-9", "start;4,m,-0,1", "start;4,t,0000",
        "start;4,t,007f", "start;4,t,009F", "start;4,t,", "start;4,t,01",
        "start;4,t,004G", "start;4,t,d800", "start;4,t,dfff", "start;4,t,d800d800",
        "start;4,c,111", "start;4,c,112", "start;4,c,999", "start;4,k,0,102",
        "start;4,k,0,103", "start;4,k,0,116", "start;88,b,1", "start;83,b,1",
        "start;4,t,d8000041", "start;4,t,202e", "start;4,t,2068", "start;4,t,FFFF",
        "start;4,t,0020;5,t,000A", "start;69,b,1","start;40,b,1","start;224,b,1",
        "start;42,b,1","start;41,b,1","start;70,b,1","start;43,b,1","start;0,t,1234",
        "start;2147483648,t,1234","start;4,t,0058 execute"
    };
    for(size_t i=0;i<sizeof invalid/sizeof *invalid;++i) {
        post(invalid[i],"\"invalid\"");
        assert(!ha_count);
    }
    char packet[512]="start";
    for(int i=4;i<29;++i) {
        snprintf(packet+strlen(packet),sizeof packet-strlen(packet),";%d,b,1",i);
        if(i==27) post(packet,"\"active\":true");
    }
    post(packet,"\"invalid\""); stopped("invalid");
    strcpy(packet,"start;4,t,");
    for(int i=0;i<32;++i) strcat(packet,"0058");
    post(packet,"\"active\":true");
    strcat(packet,"0041"); post(packet,"\"invalid\""); stopped("invalid");
    /* Every truncation of a valid request must be bounds-safe. */
    const char *complete="start;4,t,d83dde01;5,k,15,8;6,m,-64,64;7,s,1,1;8,o,12\r\n";
    for (size_t i=0; i<strlen(complete); ++i) {
        HostBinding parsed[HA_COUNT]={0};
        char *cut=strndup(complete,i);
        assert(!ha_parse(cut,parsed));
        free(cut);
    }
}
int main(void) {
    assert(init_session());
    const char *simple="start;4,b,1";
    post(simple,"\"blocked\"");
    int lifetime[2]; assert(socketpair(AF_UNIX,SOCK_STREAM,0,lifetime)==0);
    clients[0]=(X68Client){.stream=1,.fd=lifetime[0]};
    endpoint(simple,"wrong",X68_ORIGIN,"","404");
    endpoint(simple,gp_token,"https://other.example","","404");
    endpoint(simple,gp_token,X68_ORIGIN,"Content-Length: 0\r\n","404");
    endpoint(simple,gp_token,X68_ORIGIN,"Transfer-Encoding: chunked\r\n","404");
    endpoint(simple,gp_token,X68_ORIGIN,"x-actions: ping\r\n","\"invalid\"");
    assert(!ha_count && !host_sent);
    reject_bad_input();
    host_conflict='B';
    post("start;4,t,2699;5,b,1","\"conflict\"");
    stopped("conflict");
    host_conflict=0;
    puts("Session checks, malformed requests, bounds, Unicode and atomic registration passed");

    post("start;4,t,00a9d83dDC4D;5,k,3,16;6,m,-12,0;7,s,-2,1;8,b,4;9,v,30,-5;10,o,12",
         "\"ok\":true,\"active\":true");
    assert(ha_count==7 && !host_sent);
    post("ping","\"active\"");
    uint64_t t=ha_heartbeat;
    pressed(0,t);
    assert(host_size==6 && host_packet[0].ki.wScan==0xa9 && host_packet[1].ki.dwFlags==6);
    assert(host_packet[2].ki.wScan==0xd83d && host_packet[4].ki.wScan==0xdc4d);
    pressed(1,t+1);
    assert(host_size==6 && host_packet[0].ki.wVk==VK_CONTROL && host_packet[1].ki.wVk==VK_SHIFT);
    assert(host_packet[2].ki.wVk=='M' && host_packet[3].ki.dwFlags==KEYEVENTF_KEYUP);
    assert(host_packet[4].ki.wVk==VK_SHIFT && host_packet[5].ki.wVk==VK_CONTROL);
    pressed(4,t+2); pressed(4,t+3);
    assert(host_sent==4 && host_size==2 && host_packet[0].mi.dwFlags==MOUSEEVENTF_XDOWN);
    assert(host_packet[1].mi.dwFlags==MOUSEEVENTF_XUP && host_packet[1].mi.mouseData==1);
    pressed(6,t+4);
    char obs[80]={0}; assert(read(lifetime[1],obs,sizeof obs-1)>0);
    assert(!strcmp(obs,"event: op-obs\ndata: 12\n\n"));
    assert(host_sent==4);
    trigger(4,t);
    ha_tick(t+200);
    simulated[VK_SHIFT]=1;
    pressed(4,t+201);
    simulated[VK_SHIFT]=0;
    assert(host_sent==4);
    puts("UTF-16 packet, Discord chord, click, OBS event and stale/modified input passed");

    simulated['C']=1;
    pressed(2,t+210);
    assert(host_sent==5 && host_size==1 && host_packet[0].mi.dx==-12);
    ha_tick(t+225); assert(host_sent==5);
    ha_tick(t+226); assert(host_sent==6);
    simulated['C']=0; ha_tick(t+250); assert(host_sent==6);
    simulated['D']=1; pressed(3,t+260);
    assert(host_sent==7 && host_size==2 && host_packet[0].mi.dwFlags==MOUSEEVENTF_HWHEEL);
    assert((int32_t)host_packet[0].mi.mouseData==-240 && host_packet[1].mi.mouseData==120);
    ha_tick(t+509); assert(host_sent==7);
    ha_tick(t+510); assert(host_sent==8);
    simulated['D']=0;
    simulated['F']=1; pressed(5,t+550);
    assert(host_sent==9 && host_packet[0].mi.dx==6 && host_packet[0].mi.dy==-1);
    ha_tick(t+800); assert(host_packet[0].mi.dx==18);
    ha_tick(t+1050); assert(host_packet[0].mi.dx==30 && host_packet[0].mi.dy==-5);
    ha_heartbeat=t+5000;
    ha_tick(t+6550); assert(host_sent==11 && !ha_rows[5].next);
    simulated['F']=0;
    simulated[VK_F12]=1; ha_tick(t+6551); stopped("f12");
    post(simple,"\"f12\"");
    simulated[VK_F12]=0;
    post(simple,"\"active\":true"); ha_tick(ha_heartbeat+HA_LEASE); stopped("expired");
    post("ping","\"ok\":false");
    post(simple,"\"active\":true"); host_refuse=1;
    pressed(0,ha_heartbeat); stopped("blocked");
    host_refuse=0;
    post(simple,"\"active\":true");
    trigger(0,ha_heartbeat);
    post("stop","\"off\"");
    post(simple,"\"active\":true"); ha_tick(ha_heartbeat); assert(host_sent==11);
    post("stop","\"ok\":true,\"active\":false");
    stopped("off");
    post("start;89,c,233;84,k,0,88;104,k,0,115;99,c,554","\"active\":true");
    assert(host_reg[HA_FIRST]==0x61 && host_reg[HA_FIRST+1]==0x6f);
    assert(host_reg[HA_FIRST+2]==0x7c && host_reg[HA_FIRST+3]==0x6e);
    pressed(0,ha_heartbeat); assert(host_packet[0].ki.wVk==0xaf);
    pressed(1,ha_heartbeat); assert(host_packet[0].ki.wVk==13 && host_packet[0].ki.dwFlags==1);
    pressed(2,ha_heartbeat); assert(host_packet[0].ki.wVk==0x87);
    pressed(3,ha_heartbeat); assert(host_packet[0].ki.wVk==0xab);
    post("stop","\"off\"");
    puts("Media keys, numpad, F13-F24 and browser actions passed");
    close(lifetime[0]);close(lifetime[1]);
    puts("Held movement, scroll, acceleration, release, F12, timeout and shutdown passed");
    return 0;
}
