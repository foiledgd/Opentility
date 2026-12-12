#pragma once
/* Shared by the Windows worker and platform-neutral tests. The browser can
   propose only a numeric release tag and SHA-256, never an address or path. */
#include <stdint.h>
#include <string.h>

typedef struct {
    char tag[20];
    uint16_t version[3];
    uint8_t digest[32];
} UpdateRequest;

static int update_hex(char c) {
    if(c>='0' && c<='9') return c-'0';
    if(c>='a' && c<='f') return c-'a'+10;
    if(c>='A' && c<='F') return c-'A'+10;
    return -1;
}
static int update_proposal(const char *s,const uint16_t current[3],UpdateRequest *out) {
    UpdateRequest u={0};
    if(strncmp(s,"start,",6))return 0;
    const char *tag=s+6;
    s=tag;
    if(*s=='v'||*s=='V')s++;
    int order=0;
    for(int i=0;i<3;i++) {
        unsigned value=0;
        if(i!=2 || *s=='.'){
            if(i && *s++!='.')return 0;
            if(*s<'0'||*s>'9'||(*s=='0' && s[1]>='0' && s[1]<='9'))return 0;
            while(*s>='0' && *s<='9'){
                value=10*value+(unsigned)(*s++-'0');
                if(value>65535)return 0;
            }
        }
        u.version[i]=(uint16_t)value;
        if(!order)order=(int)value-current[i];
    }
    if(order<=0 || *s!=',' || s-tag>=(int)sizeof u.tag)return 0;
    memcpy(u.tag,tag,(size_t)(s-tag));s++;
    for(int i=0;i<32;i++){
        int hi=update_hex(*s++);if(hi<0)return 0;
        int lo=update_hex(*s++);if(lo<0)return 0;
        u.digest[i]=(uint8_t)(hi*16+lo);
    }
    if(strncmp(s,"\r\n",2))return 0;
    *out=u;return 1;
}

static uint16_t upd_u16(const uint8_t *b){
    return (uint16_t)(b[0]|(uint16_t)b[1]<<8);
}
static uint32_t upd_u32(const uint8_t *b){
    return upd_u16(b)|((uint32_t)upd_u16(b+2)<<16);
}

/* Read the numeric RT_VERSION resource directly. No LoadLibrary or launch. */
static inline int update_pe(const uint8_t *image,size_t size,const uint16_t version[3]) {
    if(size<256 || size>64*1024*1024 || memcmp(image,"MZ",2))return 0;
    size_t nt=upd_u32(image+60);
    if(nt>size-160)return 0;
    const uint8_t *pe=image+nt;
    uint16_t count=upd_u16(pe+6),opt=upd_u16(pe+20);
    if(memcmp(pe,"PE\0\0",4)||upd_u16(pe+4)!=0x8664 || !count || count>96 ||
       (upd_u16(pe+22)&0x2002)!=2 || opt<136 || upd_u16(pe+24)!=0x20b ||
       upd_u16(pe+24+68)!=2 || upd_u32(pe+24+108)<3 ||
       nt+24+opt+40u*count>size)return 0;
    uint32_t rva=upd_u32(pe+24+128),length=upd_u32(pe+24+132);
    if(!rva || length<92 || length>size)return 0;
    const uint8_t *base=NULL;
    for(unsigned i=0;i<count;i++) {
        const uint8_t *sec=pe+24+opt+40*i;
        uint32_t va=upd_u32(sec+12),raw=upd_u32(sec+16),offset=upd_u32(sec+20);
        if(va<=rva && length<=raw && rva-va<=raw-length &&
           offset<=size && raw<=size-offset){base=image+offset+(rva-va);break;}
    }
    if(!base)return 0;
    uint32_t at=0;
    for(int level=0;level<3;level++) {
        if(at>length-16)return 0;
        uint32_t named=upd_u16(base+at+12),ids=upd_u16(base+at+14);
        at+=16;
        if(!ids || named+ids>(length-at)/8)return 0;
        at+=named*8;
        uint32_t entry=0;
        for(uint32_t i=0;i<ids;i++,at+=8){
            if(level==2 || upd_u32(base+at)==(level==0?16u:1u)){
                entry=upd_u32(base+at+4);break;
            }
        }
        if(!entry || (entry>>31)!=(unsigned)(level<2))return 0;
        at=entry&0x7fffffffu;
    }
    if(at>length-16)return 0;
    uint32_t data=upd_u32(base+at),bytes=upd_u32(base+at+4);
    if(data<rva || bytes<92 || bytes>length || data-rva>length-bytes)return 0;
    const uint8_t *info=base+(data-rva);
    const char key[]="VS_VERSION_INFO";
    for(size_t i=0;i<sizeof key;i++)if(upd_u16(info+6+i*2)!=key[i])return 0;
    /* The authenticated release asset must identify itself as the app,
       not a helper or driver that was uploaded by mistake. */
    uint32_t end=upd_u16(info);
    if(end<92 || end>bytes)return 0;
    #define UPDATE_PRODUCT "Opentility"
    const char product[]="ProductName\0\0" UPDATE_PRODUCT;
    const uint16_t product_length = sizeof UPDATE_PRODUCT; /* including NUL */
#undef UPDATE_PRODUCT
    int match=0;
    for(uint32_t pos=92;pos+6+2*sizeof product<=end;pos+=4) {
        if(upd_u16(info+pos+2)!=product_length || upd_u16(info+pos+4)!=1)continue;
        size_t i=0;
        while(i<sizeof product && upd_u16(info+pos+6+i*2)==product[i])i++;
        if(i==sizeof product){match=1;break;}
    }
    const uint8_t *fixed=info+40;
    return match && upd_u16(info+2)==52 &&
        upd_u32(fixed)==0xfeef04bd && upd_u16(fixed+10)==version[0] &&
        upd_u16(fixed+8)==version[1] && upd_u16(fixed+14)==version[2] &&
        upd_u16(fixed+12)==0 && upd_u32(fixed+36)==1;
}
