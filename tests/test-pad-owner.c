/* Test the real loopback route and native owner boundary with a simulated driver. */
#define ATTACKTING_UPDATE_TEST
#include "test-bridge.c"
static const char *owner_a="11111111111111111111111111111111";
static const char *owner_b="22222222222222222222222222222222";
static void request(const char *op,const char *owner,const char *extra,const char *expected) {
    int fd[2];assert(socketpair(AF_UNIX,SOCK_STREAM,0,fd)==0);
    X68Client client={.fd=fd[0]};
    char header[120]={0};
    if(owner)snprintf(header,sizeof header,"X-Pad-Owner: %s\r\n",owner);
    snprintf(client.buffer,sizeof client.buffer,
        "POST /pad HTTP/1.1\r\nHost: " X68_HOST "\r\nOrigin: " X68_ORIGIN "\r\n"
        "Sec-Fetch-Site: same-origin\r\nContent-Length: 0\r\nX-Attackting: %s\r\n"
        "X-Pad: %s\r\n%s%s\r\n",gp_token,op,header,extra);
    assert(route(&client,NULL,0)==2);close(fd[0]);
    char answer[2048]={0};assert(read(fd[1],answer,sizeof answer-1)>0);close(fd[1]);
    if(!strstr(answer,expected))fprintf(stderr,"Unexpected response: %s\n",answer);
    assert(strstr(answer,expected));
}
int main(void) {
    assert(init_session());
    request("1",NULL,"","\"ok\":false");assert(gp_mode()==0);
    request("1","abc","","\"status\":\"invalid\"");
    request("1",owner_a,"x-pad-owner: 33333333333333333333333333333333\r\n","\"status\":\"invalid\"");
    request("1",owner_a,"","\"ok\":true");assert(gp_mode()==1);
    uint64_t heartbeat=gp.heartbeat;
    request("1",owner_a,"","\"status\":\"busy\"");assert(gp_mode()==1);
    request("1",owner_b,"","\"status\":\"busy\"");
    request("0",owner_b,"","\"status\":\"busy\"");assert(gp_mode()==1);
    request("4",owner_b,"","\"status\":\"busy\"");assert(gp.heartbeat==heartbeat);
    request("3,4096,0,0,100,0,0,0",owner_b,"","\"status\":\"busy\"");assert(last.buttons==0&&last.lx==0);
    request("6,1",owner_b,"","\"status\":\"busy\"");
    request("5",NULL,"","\"ok\":true");
    request("7",NULL,"","\"ok\":true");
    request("3,4096,0,0,100,0,0,0",owner_a,"","\"ok\":true");assert(last.buttons==4096&&last.lx==100);
    request("0",owner_a,"","\"ok\":true");assert(!gp_mode());
    request("1",owner_b,"","\"ok\":true");
    request("0",owner_a,"","\"status\":\"busy\"");assert(gp_mode()==1);
    simulated[123]=1;gp_tick();simulated[123]=0;assert(!gp_mode());
    request("1",owner_a,"","\"ok\":true");
    now+=GP_TIMEOUT_MS+1;gp_tick();assert(!gp_mode());
    request("1",owner_b,"","\"ok\":true");
    request("0",owner_b,"","\"ok\":true");
    request("9",NULL,"","\"ok\":false"); assert(!gp_mode());
    request("10,87",owner_a,"","\"ok\":false"); assert(!gp_mode());
    request("9",owner_b,"","\"controller\":\"ds4\""); assert(gp_mode()==1 && gp_controller()==GP_DS4);
    request("9",owner_a,"","\"status\":\"busy\"");
    request("1",owner_a,"","\"status\":\"busy\"");
    request("3,4096,0,0,0,0,0,0",owner_a,"","\"status\":\"busy\""); ds4_neutral();
    request("3,4096,0,0,0,0,0,0",owner_b,"","\"ok\":true"); assert(last_ds4.buttons==40);
    request("0",owner_a,"","\"status\":\"busy\""); assert(gp_mode()==1);
    request("0",owner_b,"","\"ok\":true"); ds4_neutral();
    request("10,87,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,100,100",owner_a,"","\"controller\":\"ds4\"");
    assert(gp_mode()==2); simulated['W']=1; gp_tick(); assert(last_ds4.ly==0);
    request("0",owner_a,"","\"ok\":true"); ds4_neutral(); simulated['W']=0;
    request("1",owner_b,"","\"controller\":\"x360\""); request("0",owner_b,"","\"ok\":true");
    puts("Owner isolation, malformed headers, delayed stops, F12 and expiry passed");
}
