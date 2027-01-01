// Dimensions in imported metres. The Charger has four sealed beams, fluted
// parking lights and three incandescent sockets behind each shaped red strip.
export const charger70Optics = /* glsl */`
  float chargerRibs(vec2 point) {
    vec2 lines=point*vec2(815.,1090.);
    vec2 detail=1.-smoothstep(vec2(.75),vec2(3.),fwidth(lines));
    return dot(detail*cos(lines),vec2(.095,.065));
  }

  vec4 chargerLens(vec4 pane,vec4 state) {
    float code=floor(pane.w+.5);
    float x=abs(pane.x), y=pane.y;
    float night=state.x, turn=state.z;
    if(code==1. && night>.5) {
      vec2 delta=vec2(x-(x>.60 ? .692 : .511),y+.080);
      float radius=length(delta);
      // Vertical flutes break up the reflected light near the perimeter.
      float line=delta.x*985.;
      float flute=.10*cos(line)*(1.-smoothstep(.75,3.,fwidth(line)));
      float core=1.-smoothstep(.009,night>1.5 ? .058 : .049,radius);
      float bowl=1.-smoothstep(.048,.067,radius);
      vec3 glass=mix(vec3(1.,.60,.25),vec3(1.,.97,.85),core);
      return vec4(glass,bowl*min(1.,.68+.32*core+flute*(1.-.78*core)));
    }
    if(code==6. || code==7.) {
      bool front=pane.z>2.4;
      vec2 delta=front ? vec2(x-.621,y+.330) : vec2(pane.z-2.134,y+.201);
      float hot=1.-smoothstep(.002,front ? .041 : .086,length(delta));
      float power=turn>1.5 ? .89 : (turn<.5 && night>.5 ? .46 : 0.);
      return vec4(1.,.20+.24*hot,.004+.045*hot,power*(.65+.35*hot+chargerRibs(delta)));
    }
    if(code==4. || code==8. || code==9.) {
      // The inboard socket is a running light. Turn overrides the brake
      // on this side only. Preserve the dark interval between flashes.
      bool outer=x>.279;
      bool stop=outer && (turn>.5 ? turn>1.5 : state.y>.5);
      if(!stop && (night<.5 || (outer && turn>.5))) return vec4(0.);
      float slope=smoothstep(.235,.365,x);
      float socket=x<.279 ? .181 : x<.477 ? .378 : .575;
      vec2 delta=vec2((x-socket)/.094,(y-.122+.008*slope)/(.014+.007*slope));
      float hot=1./(1.+dot(delta,delta*vec2(3.8,1.7)));
      float ribs=chargerRibs(pane.xy);
      vec3 pigment=stop ? vec3(1.,.006+.087*hot*hot,.001) : vec3(.70,.002,.003);
      float power=stop ? .67+.33*hot : .29+.34*hot;
      // Taper each filament at the partition and the end of the reflector.
      power*=1.-.21*(1.-smoothstep(.002,.018,abs(x-.279)));
      power*=1.-.19*smoothstep(.65,.765,x);
      return vec4(pigment,power*(.94+ribs));
    }
    if(code==11.) {
      // The custom valance has no molded sockets. Draw the clear glass
      // and brightwork even in neutral, in the same instanced lamp pass.
      vec2 point=vec2(x-.375,y+.170);
      vec2 local=point/vec2(.042,.0375);
      float radius=length(local);
      float aa=clamp(fwidth(radius),.012,.18);
      float rim=smoothstep(.76-aa,.76+aa,radius);
      vec3 chrome=vec3(.12,.13,.14)*(.87+.77*local.y+.30*cos(32.*radius));
      float hot=1.-smoothstep(.08,.79,radius);
      vec3 lens=mix(vec3(.068,.08,.092),vec3(.85+.15*hot,.71+.25*hot,.49+.35*hot),state.w);
      lens*=.69+.37*hot+1.32*chargerRibs(point);
      if(night>.5) {
        chrome*=.30;
        if(state.w<.5) lens*=.26;
      }
      return vec4(mix(lens,chrome,rim),1.-smoothstep(.97-aa,1.+aa,radius));
    }
    if(code==10. && night>.5) return vec4(1.,.83,.55,.72);
    return vec4(0.);
  }
`;
