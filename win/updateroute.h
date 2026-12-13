#pragma once
#include "updatecheck.h"

/* Single-line commands, exact lengths, no request body and no user-supplied
   URLs. Called only after the launcher host, origin and session check. */
static int update_dispatch(SOCKET fd,const char *r){
    const char prefix[]="x-update:";
    const char *value=NULL;
    for(const char *p=r;(p=strstr(p,"\r\n"))!=NULL;){
        p+=2;if(!strncmp(p,"\r\n",2))break;
        if(!_strnicmp(p,prefix,sizeof prefix-1)){
            if(value)return 0;
            value=p+sizeof prefix-1;
            value+=strspn(value," \t");
        }
    }
    int ok=0;
    const char *status="invalid";
    UpdateRequest target;
    if(value && !strncmp(value,"status\r\n",8))status=update_action(NULL,&ok);
    else if(value && !strncmp(value,"restart\r\n",9))status=update_restart(&ok);
    else if(value && update_proposal(value,update_version,&target))status=update_action(&target,&ok);
    char body[120],head[800];
    int n=snprintf(body,sizeof body,"{\"ok\":%s,\"status\":\"%s\"}",ok?"true":"false",status);
    if(n<=0||n>=(int)sizeof body)return 0;
    int len=snprintf(head,sizeof head,"HTTP/1.1 200 OK\r\n" EXTRA_HEADERS
        "Content-Type: application/json\r\nContent-Length: %d\r\n\r\n%s",n,body);
    if(len>0 && len<(int)sizeof head)send_bytes(fd,head,len);
    return 0;
}
