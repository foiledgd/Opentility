/* Linux. cc -O2 -std=c11 tests/test-native-update.c -lm -o test-update
   ./test-update dist/Opentility.exe
   No network traffic or Windows program execution. Uses the real request
   parser over a socket pair and the Windows release validator on disk. */
#define ATTACKTING_UPDATE_TEST
#include "test-bridge.c"

static const char digest[]="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

static void session_request(const char *op,const char *token,const char *origin,const char *more,
                            const char *expected){
    int fd[2];assert(socketpair(AF_UNIX,SOCK_STREAM,0,fd)==0);
    X68Client c={.fd=fd[0]};
    snprintf(c.buffer,sizeof c.buffer,
        "POST /update HTTP/1.1\r\nHost: " X68_HOST "\r\nOrigin: %s\r\n"
        "Content-Length: 0\r\nSec-Fetch-Site: same-origin\r\nx-attackting: %s\r\n"
        "X-update: %s\r\n%s\r\n",origin,token,op,more);
    assert(route(&c,NULL,0)==0);
    close(fd[0]);
    char answer[2048]={0};
    int received=(int)read(fd[1],answer,sizeof answer-1);
    assert(expected[0] ? received>0 : received==0);
    close(fd[1]);
    assert(strstr(answer,expected));
}

static void test_updater(const uint16_t installed[3]){
    UpdateRequest req={0};
    const char *bad[]={"V5.1","v5.0.99","5.1.0","6","../v6.1","V5.01.2","5.2.0-beta",
        "v5.2?","v65536.0","v5.2.65537","v5.2.0.1","6,1","v5.2.3/blah",""};
    char op[256];
    for(size_t i=0;i<sizeof bad/sizeof *bad;i++) {
        snprintf(op,sizeof op,"start,%s,%s\r\n",bad[i],digest);
        assert(!update_proposal(op,update_version,&req));
    }
    /* The bridge fixture emulates a 5.1 source. Also check the real release boundary. */
    snprintf(op,sizeof op,"start,v7.1.1,%s\r\n",digest);
    assert(!update_proposal(op,installed,&req));
    snprintf(op,sizeof op,"start,v7.1.2,%s\r\n",digest);
    assert(update_proposal(op,installed,&req));
    assert(req.version[0]==7 && req.version[1]==1 && req.version[2]==2);
    assert(!update_proposal("start,v6.0,1234\r\n",update_version,&req));
    snprintf(op,sizeof op,"start,5.1.1,%s\r\n",digest);
    assert(update_proposal(op,update_version,&req));
    assert(req.version[0]==5 && req.version[1]==1 && req.version[2]==1);
    assert(req.digest[0]==1 && req.digest[31]==0xef);
    snprintf(op,sizeof op,"start,V5.10,%s\r\n",digest);
    assert(update_proposal(op,update_version,&req));
    assert(!strcmp(req.tag,"V5.10") && req.version[1]==10);
    op[strlen(op)-2]='f';assert(!update_proposal(op,update_version,&req));
    snprintf(op,sizeof op,"start,V6.0,%s",digest);
    assert(init_session());
    session_request(op,"bad",X68_ORIGIN,"","404");
    session_request(op,gp_token,"https://example.org","","404");
    session_request(op,gp_token,X68_ORIGIN,"Transfer-ENcoding: chunked\r\n","404");
    session_request(op,gp_token,X68_ORIGIN,"Content-Length: 0\r\n","404");
    session_request("status",gp_token,X68_ORIGIN,"","\"idle\"");
    session_request("start,V6.0,bad",gp_token,X68_ORIGIN,"","\"invalid\"");
    session_request(op,gp_token,X68_ORIGIN,"","\"cancelled\"");
    session_request("restart","bad",X68_ORIGIN,"","404");
    session_request("restart",gp_token,"https://example.org","","404");
    session_request("restartx",gp_token,X68_ORIGIN,"","\"invalid\"");
    session_request("restart",gp_token,X68_ORIGIN,"X-Update: restart\r\n","");
    assert(update_restart_calls==0);
    session_request("restart",gp_token,X68_ORIGIN,"","\"invalid\"");
    assert(update_restart_calls==1);
    puts("Session gating, malformed inputs, version order and explicit cancellation passed");
}

static void test_readiness(void) {
    for(int allowed=0;allowed<2;allowed++) {
        int fd[2];assert(socketpair(AF_UNIX,SOCK_STREAM,0,fd)==0);
        X68Client c={.fd=fd[0]};
        snprintf(c.buffer,sizeof c.buffer,"GET /update-ready HTTP/1.1\r\nHost: " X68_HOST
                 "\r\nSec-Fetch-Site: %s\r\n\r\n",allowed?"same-origin":"cross-site");
        assert(route(&c,NULL,0)==0);
        close(fd[0]);
        char answer[2048]={0};assert(read(fd[1],answer,sizeof answer-1)>0);close(fd[1]);
        assert(strstr(answer,allowed?"\"version\":\"5.1.0\"":"404"));
        assert(!strstr(answer,gp_token));
    }
    puts("Restart command session gate and same-origin version readiness passed");
}

int main(int argc,char **argv) {
    assert(argc==2);
    const uint16_t build_version[3]={7,1,1};
    test_updater(build_version);
    test_readiness();
    FILE *f=fopen(argv[1],"rb");assert(f);
    assert(!fseek(f,0,SEEK_END));
    long length=ftell(f);rewind(f);
    assert(length>0);
    size_t n=(size_t)length;
    uint8_t *bytes=malloc(n);assert(bytes);
    assert(fread(bytes,1,n,f)==n);fclose(f);
    assert(update_pe(bytes,n,build_version));
    static const unsigned char product[]={'O',0,'p',0,'e',0,'n',0,'t',0,'i',0,'l',0,'i',0,'t',0,'y',0,0,0};
    size_t i=n-sizeof product;
    while(i && memcmp(bytes+i,product,sizeof product))i--;
    assert(i);
    bytes[i]='X';assert(!update_pe(bytes,n,build_version));bytes[i]='O';
    uint16_t other[3]={5,1,1};assert(!update_pe(bytes,n,other));
    for(size_t i=0;i<n/2;i+=256)assert(!update_pe(bytes,i,build_version));
    bytes[upd_u32(bytes+60)+4]=0x40;
    assert(!update_pe(bytes,n,build_version));
    memset(bytes+60,255,4);
    assert(!update_pe(bytes,n,build_version));
    free(bytes);
    puts("Real PE, mismatched version, incorrect architecture and truncation checks passed");
}
