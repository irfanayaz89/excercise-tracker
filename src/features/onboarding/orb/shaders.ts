/**
 * GLSL for the intro: the dots (one draw for ~2600 points), the soft glow behind them, the dotted
 * threads from the apps, and the Living light field behind the whole screen. GLSL ES 1.00, which
 * expo-gl runs on iOS and Android alike.
 */

/**
 * Every dot: a place on the sphere (a_uv, a_r), on the first screen's shape (a_hook) and on the body.
 * The body is placed here, on the GPU: each dot is a fixed mix (a_k) of its body part's vectors,
 * which the CPU works out once a frame for 16 parts (see body.ts). a_m: part, light from, light to,
 * and 1 for the body (0 for the floor, mat or bar).
 */
export const DOT_VS = `
precision highp float;
attribute vec2 a_uv; attribute vec2 a_r; attribute vec4 a_k; attribute vec4 a_m; attribute vec4 a_hp; attribute vec4 a_hc; attribute vec4 a_hh;
uniform vec4 u_hk; uniform vec4 u_hb; uniform float u_hYaw; uniform vec4 u_pk; uniform float u_pYaw, u_wP;
uniform vec3 u_sO[16]; uniform vec3 u_sX[16]; uniform vec3 u_sY[16]; uniform vec3 u_sZ[16]; uniform vec4 u_bl;
uniform vec2 u_res; uniform float u_dpr; uniform vec2 u_c; uniform float u_R; uniform float u_t;
uniform float u_spin, u_tilt, u_roll, u_scale, u_dim;
uniform vec4 u_w; uniform float u_wSl;
uniform vec2 u_days; uniform vec2 u_fill; uniform vec3 u_rings;
uniform float u_all; uniform vec2 u_sweep; uniform float u_ap; uniform float u_focus;
uniform vec3 u_ink, u_acc; uniform float u_wB, u_bYaw, u_wH;
varying vec4 v_col; varying float v_size;
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
/* The first screen's shape (see hook.ts): a phone whose feed scrolls, or a clock whose hands and band follow the fill. */
vec4 hookPhone(float scroll){
  vec4 p=a_hp;
  if(p.w>5.0){p.w-=10.0; float y=p.y+scroll; p.y=y-1.68*floor((y+0.85)/1.68);}
  return p;
}
vec4 hookClock(float fill){
  vec4 c=a_hc;
  if(c.w>15.0){
    float pl=c.w-20.0; c.w=0.05;
    if(pl<fill) c.w=1.0;
    else if(u_hb.w>0.5){
      float q=(pl-fill)/max(1.0-fill,1e-3)*u_hb.x; float f=fract(q);
      c.w=abs(f-0.5)>0.28?0.03:(floor(q)<u_hb.z?0.95:0.3);
    }
  }
  else if(c.w>5.0){float a=c.y>0.5?fill*6.2831853:1.0471976+fill*0.5235988; c=vec4(sin(a)*c.x,cos(a)*c.x,0.05,c.w-10.0);}
  return c;
}
/* The phone-time step's shape (see held.ts): a hand holding the phone, its thumb flicking the feed. */
vec4 held(){
  vec4 p=a_hh;
  if(p.w>35.0){p.w-=40.0; p.xyz=vec3(p.x*0.76-0.08,p.y*0.76+0.16,p.z*0.76);}
  else if(p.w>25.0){
    float s=u_pk.y; float an=-0.22*s; float c=cos(an), sn=sin(an); vec2 d=p.xy-vec2(0.38,-0.52);
    p.xy=vec2(0.38,-0.52)+vec2(d.x*c-d.y*sn,d.x*sn+d.y*c+0.05*s); p.w=p.w-30.0+0.25*s;
  }
  else if(p.w>5.0){
    p.w=min(1.0,p.w-10.0+u_pk.z*0.45); float y=p.y+u_pk.x; y=y-1.68*floor((y+0.85)/1.68);
    p.xyz=vec3(p.x*0.76-0.08,y*0.76+0.16,p.z*0.76);
  }
  return p;
}
void main(){
  float TAU=6.2831853;
  float u=a_uv.x, v=a_uv.y, a=u*TAU;
  /* sphere, with an optional share of dots packed below the fill line */
  float y=1.0-2.0*v;
  float dens=u_fill.y*step(a_r.x,0.4);
  y=mix(y,-1.0+(u_fill.x+1.0)*v,dens);
  float rr=sqrt(max(0.0,1.0-y*y));
  vec3 sph=vec3(rr*cos(a),y,rr*sin(a));
  float n=snoise(sph*1.6+vec3(0.0,u_t*0.13,u_t*0.08));
  sph*=1.0+0.035*n;
  /* concentric rings */
  float k=min(6.0,floor(7.0*sqrt(v)));
  float rk=0.2+k*0.1333;
  vec3 rng=vec3(cos(a)*rk,(a_r.y-0.5)*0.02,sin(a)*rk);
  /* world shapes spin and tilt */
  vec3 w=sph*u_w.x+rng*u_w.y;
  float cs=cos(u_spin), ss=sin(u_spin);
  w=vec3(w.x*cs+w.z*ss,w.y,-w.x*ss+w.z*cs);
  int si=int(a_m.x+0.5); vec3 bX=u_sX[si];
  vec3 bd=u_sO[si]+bX*a_k.x+u_sY[si]*a_k.y+u_sZ[si]*a_k.z+bX*(inversesqrt(max(dot(bX,bX),1e-10))*a_k.w);
  float bl=mix(a_m.y,a_m.z,u_bl.x)*u_bl.y;
  float bsy=(bd.y-u_bl.z)/0.035; bl=max(bl,u_bl.w*a_m.w*exp(-bsy*bsy)*0.95);
  float cb=cos(u_bYaw), sb=sin(u_bYaw);
  w+=vec3(bd.x*cb+bd.z*sb,bd.y,-bd.x*sb+bd.z*cb)*u_wB;
  /* the first screen's shape arrives already turned */
  vec4 hk=vec4(0.0);
  if(u_wH>0.001){
    hk=u_hk.w>0.5?hookClock(u_hk.y):hookPhone(u_hk.x);
    if(u_hk.z>0.0) hk=mix(hk,hookPhone(0.0),u_hk.z);
    float ch=cos(u_hYaw), sh=sin(u_hYaw);
    hk.xyz=vec3(hk.x*ch+hk.z*sh,hk.y,-hk.x*sh+hk.z*ch);
  }
  w+=hk.xyz*u_wH;
  vec4 hh=vec4(0.0);
  if(u_wP>0.001){
    hh=held();
    float cp=cos(u_pYaw), sp=sin(u_pYaw);
    hh.xyz=vec3(hh.x*cp+hh.z*sp,hh.y,-hh.x*sp+hh.z*cp);
  }
  w+=hh.xyz*u_wP;
  float ct=cos(u_tilt), st=sin(u_tilt);
  w=vec3(w.x,w.y*ct-w.z*st,w.y*st+w.z*ct);
  /* camera-facing shapes: an iris and a phone */
  float lr; float la=a+u_t*0.04;
  if(v>0.9){lr=1.0;}
  else if(v<0.07){lr=u_ap;}
  else{float q=(v-0.07)/0.83; lr=mix(u_ap,0.95,sqrt(q)); if(a_r.x<0.5){la=floor(u*7.0)/7.0*TAU+(lr-u_ap)*2.4+u_t*0.04;}}
  vec3 lns=vec3(cos(la)*lr,sin(la)*lr,0.3*(1.0-lr));
  vec2 sl;
  if(a_r.x<0.5){float c=cos(a), s=sin(a); sl=vec2(0.5*sign(c)*pow(abs(c),0.3),0.95*sign(s)*pow(abs(s),0.3));}
  else{sl=vec2((a_r.y-0.5)*0.84,(v-0.5)*1.7);}
  vec3 slab=vec3(sl,0.0);
  vec3 p=w+lns*u_w.z+slab*u_wSl;
  /* light: meridians, fill line, rings, all */
  float lit=u_days.y*clamp(u_days.x-floor(u*365.0),0.0,1.0);
  float line=u_fill.y*smoothstep(0.05,0.0,abs(y-u_fill.x));
  lit=max(lit,max(line,u_fill.y*step(y,u_fill.x)*0.5));
  float rl=clamp(u_rings.x-k,0.0,1.0)*(1.0-u_rings.z*0.5);
  float md=(rk-u_rings.y)/0.06; float mk=u_rings.z*exp(-md*md);
  lit=max(lit,max(rl,mk)*u_w.y);
  lit=max(lit,u_w.z*(step(0.9,v)*0.9+step(v,0.07)));
  lit=max(lit,u_wSl*(1.0-step(0.5,a_r.x))*0.25);
  lit=max(lit,u_all);
  lit=max(lit,bl*u_wB);
  lit=max(lit,hk.w*u_wH);
  lit=max(lit,hh.w*u_wP);
  float sd=(y-u_sweep.x)/0.07; float sw=u_sweep.y*exp(-sd*sd);
  /* project */
  float sc=2.8/(2.8-p.z);
  float cr2=cos(u_roll), sr2=sin(u_roll);
  vec2 xy=vec2(p.x*cr2-p.y*sr2,p.x*sr2+p.y*cr2)*u_scale;
  vec2 px=u_c+vec2(xy.x,-xy.y)*u_R*sc;
  gl_Position=vec4(px.x/u_res.x*2.0-1.0,1.0-px.y/u_res.y*2.0,0.0,1.0);
  float depth=clamp((p.z+1.0)*0.5,0.0,1.0);
  float baseA=0.12+0.42*pow(depth,1.4);
  float hot=max(sw,line*0.75);
  baseA*=1.0-0.62*u_focus;
  float alpha=mix(baseA,0.4+0.6*depth,lit)+hot*0.6;
  alpha*=u_dim;
  vec3 col=mix(u_ink,u_acc,lit);
  col=mix(col,mix(u_acc,u_ink,0.45),min(1.0,hot));
  v_col=vec4(col*alpha,alpha);
  v_size=(1.05+1.25*depth+lit*0.5+hot*0.9)*u_dpr*clamp(u_R/104.0,0.8,1.2);
  gl_PointSize=v_size;
}`;

export const DOT_FS = `
precision mediump float;
varying vec4 v_col; varying float v_size;
void main(){
  float d=length(gl_PointCoord-0.5)*2.0;
  float aa=1.0-smoothstep(1.0-2.0/max(v_size,2.0),1.0,d);
  gl_FragColor=v_col*aa;
}`;

export const QUAD_VS = `attribute vec2 a_q; void main(){gl_Position=vec4(a_q,0.0,1.0);}`;

/** The same quad, shrunk to a box in clip space (x0, y0, x1, y1), so only the pixels that can glow are shaded. */
export const BOX_VS = `attribute vec2 a_q; uniform vec4 u_box; void main(){gl_Position=vec4(mix(u_box.xy,u_box.zw,a_q*0.5+0.5),0.0,1.0);}`;

/** A soft accent glow behind the dots, fading out before the top and bottom of the picture (no hard edge). */
export const GLOW_FS = `
precision highp float;
uniform vec2 u_res; uniform float u_dpr; uniform vec2 u_c; uniform float u_R; uniform float u_glow; uniform vec3 u_acc;
void main(){
  vec2 fc=vec2(gl_FragCoord.x/u_dpr,u_res.y-gl_FragCoord.y/u_dpr);
  float r=length(fc-u_c)/u_R;
  float g=exp(-r*r*0.9)*u_glow*0.8*smoothstep(u_res.y,u_res.y-70.0,fc.y)*smoothstep(0.0,70.0,fc.y);
  gl_FragColor=vec4(u_acc*g,0.0);
}`;

/** Round sprites in screen points, for the dotted threads and the light that runs along them. */
export const SPRITE_VS = `
precision highp float;
attribute vec2 a_p; attribute float a_s; attribute vec4 a_c;
uniform vec2 u_res; uniform float u_dpr;
varying vec4 v_c; varying float v_soft; varying float v_size;
void main(){
  gl_Position=vec4(a_p.x/u_res.x*2.0-1.0,1.0-a_p.y/u_res.y*2.0,0.0,1.0);
  v_size=abs(a_s)*u_dpr; v_soft=a_s<0.0?1.0:0.0; v_c=a_c;
  gl_PointSize=v_size;
}`;

export const SPRITE_FS = `
precision mediump float;
varying vec4 v_c; varying float v_soft; varying float v_size;
void main(){
  float d=length(gl_PointCoord-0.5)*2.0;
  float hard=1.0-smoothstep(1.0-2.0/max(v_size,2.0),1.0,d);
  float soft=(1.0-d)*(1.0-d)*step(d,1.0);
  gl_FragColor=v_c*mix(hard,soft,v_soft);
}`;

/**
 * Living light: a slow aurora behind the whole screen that answers each step. Full precision: on a
 * real iPhone mediump is 16-bit, which turns the noise blocky and rounds away the slow drift, so the
 * field looks different and stands still (the Simulator runs mediump at full precision and hides it).
 */
export const LIGHT_FS = `
precision highp float;
uniform vec2 uRes; uniform float uT, uPhase, uDark, uEnergy, uGlow, uGlowY, uGlowW, uSharp, uHor, uLine, uDawn, uCool;
uniform vec3 uC0, uC1, uC2, uC3;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float v = 0., a = .5; mat2 M = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++){ v += a * noise(p); p = M * p + vec2(3.1, 1.7); a *= .5; } return v; }
float sq(float x){ return x * x; }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes; vec2 p = (uv - .5) * vec2(uRes.x / uRes.y, 1.);
  float ry = p.y + .5, t = uPhase;
  vec2 q = p * 2.2;
  vec2 a = vec2(fbm(q + vec2(0., t * .6)), fbm(q + vec2(5.2, 1.3) - vec2(t * .4, 0.)));
  float w = 1.1 + 2.4 * uEnergy;
  vec2 b = vec2(fbm(q + w * a + vec2(1.7, 9.2) + t * .25), fbm(q + w * a + vec2(8.3, 2.8) - t * .2));
  float n = fbm(q + w * b);
  float breath = 1. + .3 * sin(uT * .8);
  float band = exp(-sq((ry - uGlowY) / max(uGlowW, .02)));
  float aur = smoothstep(mix(.30, .53, uSharp), mix(.80, .58, uSharp), n);
  float ridge = uSharp * exp(-sq((n - .56) * 55.));
  float light = (aur * .85 + n * .15) * mix(.25, 1., band) * uGlow * breath + ridge * band * .7 * uGlow;
  vec3 base = mix(uC0, uC1, clamp(n * 1.3 - .2, 0., 1.) * (1. - uDark * .7));
  vec3 gc = mix(uC2, vec3(.62, .80, 1.), uCool * .55);
  vec3 col = base + gc * light * .55 * (1. - uDark * .45);
  col *= 1. - uDark * .35;
  float hd = ry - uHor;
  col += mix(uC2, uC3, uDawn) * (exp(-abs(hd) * 140.) * .9 + exp(-abs(hd) * 14.) * .22) * uLine * breath * .8;
  float sunY = uHor - .1 + .16 * uDawn; vec2 sp = vec2(p.x * .9, ry - sunY); float sd = dot(sp, sp);
  vec3 dawn = col * .7 + uC3 * (exp(-sd * 12.) * .3 + exp(-sd * 70.) * .25) + uC3 * aur * band * .12;
  col = mix(col, dawn, uDawn);
  col *= 1. - .3 * pow(length(p * vec2(1.1, .85)), 2.2);
  col *= mix(1., .55, smoothstep(.55, .05, ry));
  col += (hash(gl_FragCoord.xy + fract(uT * 7.) * 91.) - .5) / 160.;
  gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
}`;
