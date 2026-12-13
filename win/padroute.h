#pragma once
/* Controller and update loopback interface. Accept a request only from the
   launcher origin, with its unpredictable session value, and no body.
   Browser-originated sites cannot use this as a cross-origin endpoint. */
static char gp_token[33];
static int init_session(void) {
    unsigned char bytes[16];
    const char *hex="0123456789abcdef";
    if(BCryptGenRandom(NULL,bytes,sizeof bytes,BCRYPT_USE_SYSTEM_PREFERRED_RNG)!=0)return 0;
    for(int i=0;i<16;i++){gp_token[2*i]=hex[bytes[i]>>4];gp_token[2*i+1]=hex[bytes[i]&15];}
    gp_token[32]=0;
    return 1;
}
static int session_ok(const char *r) {
    for(const char *p=r;(p=strstr(p,"\r\n"))!=NULL;){
        p+=2;
        if(!_strnicmp(p,"Transfer-Encoding:",18))return 0;
    }
    return exact_header(r,"Sec-Fetch-Site","same-origin")
        && exact_header(r,"Origin",X68_ORIGIN)
        && exact_header(r,"Content-Length","0")
        && exact_header(r,"X-Attackting",gp_token)
        && !strcmp(strstr(r,"\r\n\r\n"),"\r\n\r\n");
}
static int pad_parse(const char *r,int *v) {
    const char *key="\r\nx-pad: ";
    const char *found=NULL;
    for(const char *p=r;(p=strstr(p,"\r\n"))!=NULL;p+=2) {
        if(!_strnicmp(p,key,strlen(key))){
            if(found)return 0;
            found=p+strlen(key);
        }
    }
    if(!found)return 0;
    const char *p=found;
    for(int i=0;i<28;i++) {
        int sign=1,n=0;
        if(*p=='-'){sign=-1;p++;}
        if(*p<'0'||*p>'9')return 0;
        while(*p>='0'&&*p<='9'){
            if(n>6553)return 0;
            n=10*n+(*p++-'0');
        }
        v[i]=n*sign;
        if(*p=='\r'&&p[1]=='\n')return i+1;
        if(*p++!=',')return 0;
    }
    return 0;
}
/* Per-window ownership is enforced here, rather than browser storage or locks:
   the EXE and web helper may run in different browser profiles. */
static char gp_owner[33];
static int pad_owner_read(const char *r,char owner[33]) {
    const char *found=NULL;
    for(const char *p=r;(p=strstr(p,"\r\n"))!=NULL;){
        p+=2;
        if(_strnicmp(p,"X-Pad-Owner:",12))continue;
        if(found || p[12]!=' ')return 0;
        found=p+13;
    }
    if(!found)return 0;
    for(int i=0;i<32;i++) {
        char c=found[i];
        if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))return 0;
        owner[i]=c;
    }
    if(found[32]!='\r'||found[33]!='\n')return 0;
    owner[32]=0;
    return 1;
}
static int pad_dispatch(SOCKET fd,const char *r) {
    int v[28]={0},n=pad_parse(r,v),ok=0;
    const char *status=NULL;
    char owner[33]={0};
    if(!gp_mode())gp_owner[0]=0;
    if(n==1&&(v[0]==7||v[0]==8)){status=driver_setup(v[0]==8);ok=1;}
    else if(n==1&&v[0]==5)ok=1;
    else if(n && (v[0]==0||v[0]==1||v[0]==2||v[0]==3||v[0]==4||v[0]==6||v[0]==9||v[0]==10)) {
        if(!pad_owner_read(r,owner))status="invalid";
        else if(gp_mode() && (strcmp(owner,gp_owner)||v[0]==1||v[0]==2||v[0]==9||v[0]==10))status="busy";
        else {
            if(n==1&&v[0]==0){gp_stop();ok=1;}
            else if(n==1&&v[0]==1)ok=gp_start(1,NULL,0);
            else if(n==28&&v[0]==2)ok=gp_start(2,v+1,27);
            else if(n==1&&v[0]==9)ok=gp_start_target(GP_DS4,1,NULL,0);
            else if(n==28&&v[0]==10)ok=gp_start_target(GP_DS4,2,v+1,27);
            else if(n==8&&v[0]==3)ok=gp_report(v+1,7);
            else if(n==1&&v[0]==4)ok=gp_ping();
            else if(n==2&&v[0]==6&&v[1]>=1&&v[1]<=15&&gp_mode()==1){
                Sleep(v[1]);ok=1;
            }
            if(ok&&(v[0]==1||v[0]==2||v[0]==9||v[0]==10))memcpy(gp_owner,owner,sizeof gp_owner);
        }
    }
    if(!gp_mode())gp_owner[0]=0;
    char body[160],head[640];
    int m=snprintf(body,sizeof body,"{\"ok\":%s,\"mode\":%d,\"status\":\"%s\",\"controller\":\"%s\"}",ok?"true":"false",gp_mode(),status ? status : gp_status(),gp_controller()==GP_DS4?"ds4":"x360");
    if(m<=0||m>=(int)sizeof body)return 0;
    int len=snprintf(head,sizeof head,"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: keep-alive\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Length: %d\r\n\r\n%s",m,body);
    return (len>0&&len<(int)sizeof head&&send_bytes(fd,head,len))?2:0;
}
