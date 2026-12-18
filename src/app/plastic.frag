#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 color;

uniform sampler2D uArt, uNoise;
uniform float uSplit, uFilter, uSeal, uContact;
uniform vec3 uGrade;
uniform vec2 uResolution, uShape, uOrigin, uTile, uSeed, uImageScale, uFlip;
uniform int uMode, uPreset, uPullCount;
uniform bool uHasArt, uLayer;
uniform float uRotation, uAngle, uLight, uAmount, uGloss, uRefract, uDensity, uTension, uEdge, uDetail;
uniform vec3 uTint;
uniform vec4 uVariation, uPrimary, uSecondary, uSupports;
uniform sampler2D uStrokes;


mat2 rotate(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}
float sat(float a) { return clamp(a, 0., 1.); }
float sq(float a) { return a*a; }
float line(float d, float w) { return exp2(-sq(d / w)); }
// Integrate a narrow reflection over its approximate pixel footprint.
float spec(float d, float width, float pixel) {
  float spread = sqrt(width*width + pixel*pixel);
  return line(d,spread) * width / spread;
}
float footprint(float field) {
  return uFilter*length(vec2(dFdx(field), dFdy(field)));
}
float min2(vec2 v) { return min(v.x, v.y); }

// A repeating random lattice. Quintic interpolation keeps the normal continuous
// through the knots, including when a stroke stretches a small region.
vec2 noiseGradient(vec2 p, out mat2 D) {
  vec2 f = fract(p);
  vec2 df = 30.*f*f*(1.-f)*(1.-f);
  f = f*f*f*(f*(f*6.-15.)+10.);
  ivec2 i = ivec2(floor(p));
  vec2 a = texelFetch(uNoise,i&255,0).rg;
  vec2 b = texelFetch(uNoise,(i+ivec2(1,0))&255,0).rg;
  vec2 c = texelFetch(uNoise,(i+ivec2(0,1))&255,0).rg;
  vec2 d = texelFetch(uNoise,(i+1)&255,0).rg;
  D = 2.*mat2(df.x*mix(b-a,d-c,f.y),df.y*mix(c-a,d-b,f.x));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y)*2.-1.;
}
vec2 noise(vec2 p) {
  mat2 unused;
  return noiseGradient(p,unused);
}
// Chain the Jacobians in material coordinates. In particular, never take a
// screen derivative of a normal that was itself made from screen derivatives.
vec2 warp(vec2 p, out mat2 D) {
  mat2 A,B,C,E;
  vec2 a = noiseGradient(p * 2.7 + uSeed,A);
  A *= 2.7;
  vec2 b = noiseGradient(p * 5.1 + a*.19 + uSeed.yx,B);
  B *= mat2(5.1) + A*.19;
  vec2 c = noiseGradient(p * 11.3 - uSeed + b*.22,C);
  C *= mat2(11.3) + B*.22;
  vec2 e = noiseGradient(p*25.+uSeed+c*.27,E);
  E *= mat2(25.)+C*.27;
  D = .128*A + .039*B + .012*C + .0024*E;
  return .128*a + .039*b + .012*c + .0024*e;
}

// Apply inverse displacements in reverse order so the next drag always grips
// the visible sheet. Smoothing attenuates the ridges along the entire stroke.
float integral(float x) {
  return x*inversesqrt(.52+x*x);
}
// The gradient of a Gaussian swept along a segment. The end-cap terms
// cancel at a straight join. At crossings, every nearby span contributes
// instead of flipping to a different nearest-segment normal.
float erfApprox(float x) {
  x = clamp(x,-3.5,3.5);
  return tanh(1.128379*x*(1.+.09*x*x));
}
vec2 sweptSlope(vec2 along, vec2 normal, float x, float y, float span, float w) {
  float a = x/w, b = (span-x)/w, h = y/w;
  float coverage = .5*(erfApprox(a)+erfApprox(b));
  float ends = .282095*(exp(-b*b)-exp(-a*a));
  return (normal*(h*coverage)+along*ends)*exp(-h*h);
}
vec2 sculpt(vec2 p, out float remaining, out vec2 fold, out vec4 depth) {
  // Accumulate the two pressure brushes front to back. XY holds the
  // shoulder slope, Z the painted air gap, W the remaining coverage.
  depth = vec4(0.,0.,0.,1.);
  remaining = 1.;
  fold = vec2(0.);
  for (int i = 0; i < uPullCount; i++) {
    vec4 bounds = texelFetch(uStrokes,ivec2(0,i),0);
    vec4 tool = texelFetch(uStrokes,ivec2(1,i),0);
    float r = tool.x;
    vec4 box = (bounds-.5)*uShape.xyxy;
    vec2 outside = max(box.xy-p,p-box.zw);
    int mode = int(tool.y);
    if (mode>=4 && uPreset!=6) continue;
    if (max(outside.x,outside.y) > (mode == 3 ? .84 : 2.)*r) continue;
    if (mode == 1) {
      vec4 endpoints = texelFetch(uStrokes,ivec2(2,i),0);
      vec2 pivot = (endpoints.xy-.5)*uShape;
      vec2 v = (endpoints.zw-endpoints.xy)*uShape;
      vec2 delta = (p-pivot)/r;
      float turn = clamp((v.x-v.y*.45)/r,-2.,2.)*3.6;
      float falloff = exp2(-dot(delta,delta)*2.5)*(1.-smoothstep(2.,3.9,dot(delta,delta)));
      p = pivot+rotate(-turn*falloff)*(p-pivot);
      continue;
    }
    // Stress moves the ridge by a fraction of its width, independent of
    // pixel resolution. Every segment sees the same continuous displacement.
    vec2 stress = vec2(0.);
    if (mode == 3) stress = noise(p*12.+uSeed)+.27*noise(p*35.+uSeed.yx);
    vec2 probe = p + (.036*r)*stress;
    float width = .083*(1.+.29*stress.y);
    float best = 99.;
    vec3 pressure = vec3(0.);
    vec2 ridge = vec2(0.), shoulder = vec2(0.);
    vec2 drag = vec2(0.);
    for (int j = 0; j < int(tool.z); j++) {
      if (mode==3 && (j&7)==0) {
        vec4 range = (texelFetch(uStrokes,ivec2(2+int(tool.z)+(j>>3),i),0)-.5)*uShape.xyxy;
        vec2 skip = max(range.xy-probe,probe-range.zw);
        if (max(skip.x,skip.y)>.79*r) { j+=7; continue; }
      }
      vec4 segment = (texelFetch(uStrokes,ivec2(j+2,i),0)-.5)*uShape.xyxy;
      vec2 v = segment.zw-segment.xy;
      float len = length(v);
      float t = sat(dot(probe-segment.xy,v)/max(.00000001,len*len));
      vec2 local = (probe-segment.xy-v*t)/r;
      float dist = dot(local,local);
      best = min(best,dist);
      if (mode>=4) {
        // Average nearby directions at bends. A tap is a valid zero-length
        // span and repeated mouse samples must not increase brush strength.
        float w = exp2(-11.*dist)*max(len/r,.003);
        pressure += vec3(local,1.)*w;
        continue;
      }
      if (mode == 2 || len < .000001 || (mode == 3 && dist > .62)) continue;
      vec2 axis = v/len, normal = vec2(-axis.y,axis.x);
      vec2 z = (probe-segment.xy)/r;
      float u = dot(z,axis), h = dot(z,normal);
      if (mode == 3) {
        ridge += sweptSlope(axis,normal,u,h,len/r,width);
        shoulder += sweptSlope(axis,normal,u,h,len/r,.198);
      } else {
        // Integrate a local drag along the polyline. Short and long gestures
        // have the same falloff, independent of pointer sampling frequency.
        shoulder += sweptSlope(axis,normal,u,h,len/r,.49);
        float travel = integral(u)+integral(len/r-u);
        drag += axis*(.72*r*travel*exp2(-2.25*h*h));
      }
    }
    if (mode>=4) {
      float cover = 1.-smoothstep(.016,1.,best);
      float weight = cover * depth.w;
      float lifted = mode==5 ? 1. : 0.;
      depth.xy += (lifted-.5)*.64*weight*pressure.xy/max(pressure.z,.00000001);
      depth.z += lifted*weight;
      depth.w *= 1.-cover;
    } else if (mode == 2) {
      remaining *= 1.-smoothstep(.02,.76,exp2(-3.*best));
    } else if (mode == 3) {
      if (best>.62) continue;

      vec2 profile = ridge*(2.08+.59*stress.x)-shoulder*(.44+.16*stress.y);
      profile *= 1.+.39*dot(ridge,rotate(uAngle)*vec2(.77,.64));
      // Bound the displacement and energy of repeated or overlapping folds.
      fold += remaining*profile*inversesqrt(1.+.68*dot(profile,profile));
      p -= .065*r*remaining*shoulder*inversesqrt(1.+dot(shoulder,shoulder));
    } else {
      float force = length(drag)/r;
      float taper = 1.-smoothstep(1.,3.2,best);
      p -= drag*.83*taper/(1.+force*.32);
      fold += .13*shoulder*sat(force)*taper*remaining;
    }
  }
  fold *= inversesqrt(1.+.57*dot(fold,fold));
  return p;
}

// Uneven parallel ridges. Each scale has independent longitudinal drift,
// with tension stretching the ridges and compressing their shoulders.
vec2 ridges(vec2 p, float stretch) {
  vec2 s = noise(p);
  vec2 t = noise(p*vec2(2.23,1.4)+23.1);
  vec2 u = noise(p*vec2(5.3,2.8)-14.3);
  float sheet = s.x + .33*t.x+.12*u.y;
  float slope = sheet*inversesqrt(sheet*sheet+.07)*(.62+.36*s.y);
  float narrow = s.y + .24*t.y + .07*u.x;
  float ridge = narrow*exp2(-sq(narrow*(4.2+3.*stretch))) * 7.;
  return vec2(slope+ridge*.58+.19*t.y+.12*u.x, (s.y+t.x*.5+u.y*.2)*.25);
}

// Smooth transverse displacement with its exact coordinate derivative.
// Parameter order is axis tilt, origin, signed strength and bend radius.
void deflect(inout vec2 q, inout mat2 J, vec4 bend, float loose) {
  vec2 axis = vec2(bend.x,1.);
  float h = dot(q,axis)-bend.y;
  float curvature = sqrt(h*h+bend.w*bend.w+.006*loose);
  q.x += bend.z*(curvature-.23);
  J = (mat2(1.)+outerProduct(vec2(bend.z*h/curvature,0.),axis))*J;
}

vec2 filmSlope(vec2 p, out float fiber) {
  float flow = uPreset == 3 ? 1.07 : uPreset == 2 ? 1.36 : uPreset == 4 ? .89 :
               uPreset == 1 ? .37 : .58;
  float baseAngle = uPreset == 0 ? 1.02 : uPreset == 3 ? 1.28 : uPreset == 5 ? .24 : uPreset == 1 ? 1.39 : .45;
  mat2 J = rotate(-uAngle-baseAngle-uVariation.x);
  vec2 q = J*p;
  if (uPreset == 4) {
    vec2 center = (uSupports.xy+uSupports.zw)*vec2(.89,.51);
    vec2 v = q-center;
    mat2 Dw;
    vec2 delta = v+warp(q,Dw)*.21;
    float radius = sqrt(dot(delta,delta)+.00015);
    float rate = 2.7*uVariation.z;
    float angle = sign(uPrimary.z)*7.8*uVariation.y*exp(-rate*radius);
    vec2 grad = transpose(mat2(1.)+.21*Dw)*delta*(-rate*angle/radius);
    mat2 R = rotate(angle);
    vec2 rv = R*v;
    J = (R+outerProduct(vec2(-rv.y,rv.x),grad))*J;
    q = center + rv;
  }
  float loose = 1.-uTension;
  deflect(q,J,uPrimary,loose);
  deflect(q,J,uSecondary,loose);
  if (uPreset == 1) {
    // Two localized supports deflect a taut sheet. Across the contact
    // patch, neighboring folds bunch on one side and fan out on the other.
    for (int i=0; i<2; i++) {
      float side = i==0 ? 1. : -1.;
      vec2 d = q-(i==0 ? uSupports.xy : uSupports.zw);
      vec2 weight = vec2(9.,18.);
      float amplitude = side*(.11+.13*uTension)*exp(-dot(d*d,weight));
      J = (mat2(1.)+outerProduct(vec2(amplitude,0.),-2.*d*weight))*J;
      q.x += amplitude;
    }
  }
  mat2 D;
  vec2 field = warp(q,D);
  // Flatter patches alternate with bunched microfolds. They follow
  // the same deformed coordinates as the longer ridges.
  vec2 ripple = noise(rotate(.67)*q*7.3+uSeed.yx);
  float bunch = smoothstep(-.36,.78,ripple.x+.52*field.y);
  float micro = bunch*uDetail*(uPreset == 1 ? .42 : uPreset == 2 ? 1.31 : 1.06);
  float amplitude = uVariation.y*flow*(.73+loose*1.4);
  J = (mat2(1.)+amplitude*D)*J;
  q += field*amplitude;
  q += micro*(.012*noise(q*23.-uSeed) + .0037*noise(q*62.+uSeed));
  // Shear within each bundle wrinkles the compressed side of the fold.
  q.x += .005*micro*noise(q*vec2(98.,35.)+uSeed.yx).x;
  float freq = uVariation.z*(9.+uDensity*31.)*(uPreset == 1 ? 1.51 : uPreset == 2 ? 1.03 : uPreset == 4 ? 1.43 : uPreset == 3 ? 1.45 : 1.15);
  float stretch = uVariation.w*(uPreset == 2 ? .38 : uPreset == 1 ? .058 : .122)*(.32+loose*1.5);
  vec2 fine = noise(q*vec2(freq*4.7, freq*stretch*1.41)+uSeed);
  vec2 offset = noise(q*vec2(freq*1.86,freq*stretch*.5)-uSeed);
  float phase = fine.x+.24*offset.y;
  float pixel = min(1.,footprint(phase));
  fiber = (spec(phase-.28,.044,pixel) + .51*spec(phase-.54,.018,pixel)) *
          smoothstep(-.31,.66,offset.x) * (.74+.46*fine.y);
  // A family of fine tension striations winds along the material.
  float thread = q.x*freq*2.9+.39*offset.x+.17*fine.y;
  float separation = abs(fract(thread+.5)-.5);
  float spread = footprint(thread);
  float stripes = spec(separation,.056,spread)+.45*spec(separation-.18,.022,spread);
  float weight = (1.-smoothstep(.25,.88,spread))*smoothstep(-.57,.6,offset.y+.42*ripple.y);
  fiber = uDetail*(fiber*1.33+stripes*weight*(uPreset == 1 ? 1.15 : .46));
  vec2 a = ridges(q*vec2(freq, freq*stretch)+uSeed,uTension);
  vec2 b = ridges(rotate(1.17)*q*vec2(freq*1.3, freq*.28)+uSeed.yx,uTension);
  float crossFold = (uPreset == 2 ? .48 : uPreset == 5 ? .19 : uPreset == 1 ? .025 : .095)*(.38+1.19*bunch);
  vec2 slope = a*vec2(1.,stretch) + rotate(-1.17)*b*crossFold;
  vec2 threadSlope = noise(q*vec2(freq*9.7,freq*stretch*2.1)+uSeed.yx);
  slope += (fine*vec2(.21,.079)+threadSlope*vec2(.075,.017))*uDetail*(.47+1.07*bunch);
  // Orient reflections along the local tangent, independently of pixel density.
  vec2 tangent = vec2(J[0].x,J[1].x);
  vec2 axis = tangent*inversesqrt(.013+dot(tangent,tangent));
  return mat2(axis,vec2(-axis.y,axis.x))*slope + field*.62;
}

// Intersect the reflected ray with two softboxes on a plane above the
// sheet. Normals facing away from the plane only see the surrounding strip.
float boxLight(vec2 xy, vec2 halfSize, float blur) {
  vec2 d = abs(xy)-halfSize;
  float distance = length(max(d+.034,0.))+min(max(d.x,d.y)+.034,0.)-.034;
  float feather = blur + min(footprint(distance),.25);
  return 1.-smoothstep(-feather,feather,distance);
}
// Integrate both edges of a luminous strip. The angular aperture controls
// its area, while surface roughness and pixel size only soften the penumbra.
float stripLight(float d, float halfWidth, float blur) {
  float pixel = footprint(d);
  float b = sqrt(blur*blur+pixel*pixel*1.44);
  return smoothstep(-b,b,d+halfWidth)-smoothstep(-b,b,d-halfWidth);
}
float studio(vec2 p, vec2 slope, float rough, out vec2 refracted) {
  vec3 n = normalize(vec3(slope,1.));
  vec3 ray = reflect(vec3(0.,0.,-1.),n);
  mat2 lightFrame = rotate(-uLight);
  vec2 r = lightFrame*ray.xy;
  vec2 hit = lightFrame*p + r*1.35/max(ray.z,.15);
  float area = boxLight(hit-vec2(1.13,.15), vec2(.095,.85), .024+rough*.4)
             + .65*boxLight(hit+vec2(1.58,-.38), vec2(.042,1.13),.016+rough*.27);
  area *= smoothstep(.15,.23,ray.z);

  // Snell refraction at the entrance and exit of a thin, slightly bent
  // sheet. A parallel pair of interfaces only displaces the ray laterally.
  const float ior = 1.47;
  const float f0 = ((ior-1.)/(ior+1.))*((ior-1.)/(ior+1.));
  float F = f0 + (1.-f0)*pow(max(0.,1.-n.z),5.);
  vec3 inner = refract(vec3(0.,0.,-1.),n,1./ior);
  vec3 exitNormal = normalize(vec3(slope*.79,1.));
  vec3 transmitted = refract(inner,exitNormal,ior);
  refracted = .002*inner.xy/max(.18,-inner.z) + .112*transmitted.xy/max(.22,-transmitted.z);
  // Curved studio reflectors. Vary the aperture with direction, so a
  // tight crease can open into a broad reflection and then disappear.
  float tilt = length(slope);
  float illum = tilt + .136*r.x + .058*r.y + .05*p.x;
  float lit = .76+.24*r.x+.19*r.y;
  float spread = .0065+rough*rough*.18;
  float slack = uPreset == 1 ? .62 : uPreset == 5 ? .59 : uPreset == 2 ? .83 : .94;
  float aperture = slack*(.011+.055*smoothstep(-.51,.82,r.y-.47*r.x));
  float key = stripLight(illum-.45,aperture,spread);
  float strip = stripLight(illum-.57+.064*r.x,.010,spread*.81)*smoothstep(-.36,.78,r.y);
  float filament = stripLight(illum-.353-.047*r.y,.0065,spread*.77);
  float contour = stripLight(tilt-.885-.174*r.x,.011,spread*.85);
  float bounce = stripLight(tilt-.78+.09*r.y-.14*r.x,.025*slack,spread*1.16);
  // A second, diffuse reflection from the lip of the key light is only
  // visible on facets turned towards it. It softens one side of the band.
  float skirt = .24*line(illum-.442+aperture,aperture*1.03+spread);
  float soft = .09*line(illum-.439,aperture*1.43+spread) + skirt*smoothstep(-.65,.28,r.y);
  float edge = stripLight(illum-.457-aperture*1.72,.0046,spread*.84)
             * smoothstep(-.27,.63,r.x-.67*r.y);
  float rim = tilt+.092*r.y+.05*r.x-.21;
  float kicker = stripLight(rim,slack*(.008+.013*sat(r.x+.5)),spread*.87);
  float env = ((key*1.45+strip*1.43+soft+edge*1.37)*lit + bounce*(1.11-.39*r.y) + (filament*1.18+contour*1.41)
              + kicker*(.83-.55*r.x+.28*r.y))*(1.-rough*.46);
  return (env+area*1.15*slack)*(1.+min(1.5,12.*(F-f0)));
}

// The edges act as anchor points. A group of tension lines converges
// at each grip. A curled shoulder catches a second, thinner reflection.
vec2 tensionLines(vec2 p, float foot) {
  bool zip = uPreset == 5;
  // Anchors stay on the weld as the grain rotates. Nearby ridges bend
  // together, spreading as the load dissipates inside the sleeve.
  vec2 q = p;
  vec2 fine = noise(q*26.+uSeed);
  vec2 warp = noise(q*6.+uSeed.yx) + fine*.09;
  float loose = 1.-uTension;
  float softness = 1.-uGloss;
  vec2 result = vec2(0.);
  for (int i = 0; i < 12; i++) {
    float side = i < 6 ? -1. : 1.;
    float group = float(i % 6);
    vec2 rand = noise(uSeed+float(i)*13.1);
    vec2 anchor = .5*uShape*vec2(side,zip ? -1. : -side);
    anchor.x *= .83+.135*noise(uSeed-5.*side).x;
    anchor.y += .066*uEdge*(zip ? 4. : side);
    float pull = .105*sin(uAngle+side);
    vec2 dir = rotate((zip ? 1.57+side*.37 : -.72) + pull + (group-2.5)*.096 + rand.x*.08)
               * vec2(zip ? 1. : -side,0.);
    vec2 v = q-anchor;
    float t = dot(v,dir);
    float h = dot(v,vec2(-dir.y,dir.x));
    float along = t/(.46+.25*rand.y+uDensity*.31);
    float falloff = smoothstep(-.02,.1,along)*(1.-smoothstep(.18,.98,along));
    float sweep = (side*.23+rand.y*.19)*t*t + (.009*warp.x+.003*warp.y)*smoothstep(0.,.22,t);
    float curl = sweep*(.43+loose*1.25);
    float d = h + curl;
    float width = .00032+(.00126+.0009*rand.x)*falloff*(1.+.38*warp.y);
    float offset = width*(3.4+2.7*warp.y) + .0027*along;
    float intensity = falloff*(.58+.39*cos(uLight+5.*rand.y))*smoothstep(-.9,.48,warp.y+.26*rand.x);
    intensity *= .70+.39*sin(t*19.+5.*rand.x+warp.x);
    float light = spec(d,width*(.81+softness),foot) + .63*spec(d-offset,width*.43,foot)
                + .24*line(d,width*3.);
    result += intensity*vec2(light, d/width*line(d,width*4.)*.5);
  }
  return result;
}

// Extruded zipper track. Light and dark lobes on opposite sides of the
// rounded ridge model the raised tongue, groove and outer flange.
vec2 rail(float y, float radius, float foot, float fromLight) {
  float d = y/radius;
  float w = foot/radius;
  float body = line(d,.96);
  float shine = .19*body + .72*spec(d+.46*fromLight,.24,w)
              + .35*spec(d-.69*fromLight,.12,w)
              + .48*spec(abs(d)-1.07,.11,w);
  float occlusion = .44*line(d-.27*fromLight,.36)+.36*line(abs(d)-1.35,.20);
  return vec2(shine,occlusion);
}

// Heat-welded margins flatten the rim. A separate grip lip, two interlocking
// tracks and a compressed end stop close the bag below the opening.
vec2 seam(vec2 uv, vec2 p, float edge, float foot, out float flatten) {
  flatten = 0.;
  if (edge <= 0.) return vec2(0.);
  vec2 dist = (.5-abs(uv-.5))*uShape;
  float corner = min(edge*.96,.022);
  vec2 margin = corner-dist;
  float d = corner - length(max(margin,0.)) - min(max(margin.x,margin.y),0.);
  float horizontal = smoothstep(-.38*edge,.38*edge,dist.x-dist.y);
  vec2 jitter = noise(p*vec2(57.,42.)+uSeed);
  float offset = d + jitter.x*.00069 + noise(p*10.+uSeed).x*.0015;
  float core = 1.-smoothstep(edge*.57,edge*.96,offset);
  vec2 stamp = cos(p*1300.+jitter.y*1.2+offset*340.);
  float teeth = mix(stamp.y,stamp.x,horizontal);
  float crimp = .12+.11*sat(teeth)*(.7+jitter.x)+.075*sin(offset*1440.+jitter.y);
  float wire = spec(offset-.002,.0008,foot)*.69 + spec(offset-edge*.58,.00092,foot)*.57 +
               spec(offset-edge*.74,.00061,foot)*.31 + spec(offset-edge*.96,.00083,foot)*.40;
  vec2 seal = vec2(core*crimp+wire*(.68+.45*jitter.x),core*.16);
  flatten = core*.72;
  float fade = smoothstep(0.,.009,edge);
  if (uPreset == 5) {
    float endStop = smoothstep(.49*edge,1.6*edge,dist.x);
    float x = p.x;
    vec2 slow = noise(vec2(x*4.,uSeed.y)+uSeed);
    float sag = .0038*slow.x+.0016*noise(vec2(x*12.,1.)+uSeed).x+.00032*jitter.x;
    float y = uv.y*uShape.y-edge*3.19-sag*endStop;
    float width = edge*(.14+.26*uSeal)*(.98+.037*slow.y)*(.5+.5*endStop);
    float side = cos(uLight)*.74+.26;
    float grip = smoothstep(1.05*edge,1.32*edge,dist.y)*(1.-smoothstep(-1.46*edge,-1.22*edge,y));
    float rib = (y+.68*edge)/(.19*edge);
    float bars = spec(fract(rib+.5)-.5,.13,foot/(.19*edge));
    seal.x += (.053 + .21*bars)*grip;
    vec2 rails = rail(y+width*1.47,width,foot,side)
               + rail(y-width*1.47,width,foot,side);
    float flange = 1.-smoothstep(3.25*width,4.*width,abs(y));
    float ends = (1.-endStop)*flange;
    seal += endStop*(rails*(.85+.14*slow.y+.074*jitter.y) + vec2(.11,.08)*flange);
    seal.x += .38*spec(abs(y)-3.5*width,.00066,foot)+ends*(.34+.16*teeth);
    flatten = max(flatten, max(.93*flange, .65*grip));
  }
  flatten *= fade;
  flatten = max(flatten,1.-smoothstep(-foot,foot,d));
  return max(vec2(0.),seal)*fade*smoothstep(-foot,foot,d);
}

// Bounded cubic reconstruction for magnified photographs. Limit overshoot
// around hard edges such as white type against a dark cover.
vec4 reconstructionWeights(float t) {
  float g = 1.-t;
  return vec4(-.5*t*g*g, 1.+t*t*(1.5*t-2.5), 1.+g*g*(1.5*g-2.5), -.5*g*t*t);
}
vec4 samplePhoto(vec2 uv, vec2 dx, vec2 dy) {
  ivec2 dimensions = textureSize(uArt,0);
  vec2 size = vec2(dimensions);
  float footprintSize = max(length(dx*size),length(dy*size));
  vec4 base = textureGrad(uArt,uv,dx,dy);
  if (footprintSize >= 1.) return base;
  vec2 pos = uv*size-.5;
  ivec2 start = ivec2(floor(pos))-1;
  vec4 wx = reconstructionWeights(fract(pos.x));
  vec4 wy = reconstructionWeights(fract(pos.y));
  vec4 result = vec4(0.);
  vec4 low = vec4(1.), high = vec4(0.);
  for (int j=0; j<4; j++) {
    for (int i=0; i<4; i++) {
      ivec2 at = clamp(start+ivec2(i,j),ivec2(0),dimensions-1);
      vec4 texel = texelFetch(uArt,at,0);
      result += wx[i]*wy[j]*texel;
      if (i>=1 && i<=2 && j>=1 && j<=2) {
        low = min(low,texel);
        high = max(high,texel);
      }
    }
  }
  return mix(clamp(result,low,high),base,smoothstep(.62,1.,footprintSize));
}

// Reconstruct a soft disk using trilinear taps with a continuous mip level.
// Use material-space distances so the blur stays put when the view changes.
vec4 diffusePhoto(vec2 uv, vec2 dx, vec2 dy, float radius) {
  if (radius<=0.) return samplePhoto(uv,dx,dy);
  vec2 span = radius*abs(rotate(-uRotation)*(1./uImageScale));
  vec2 texels = vec2(textureSize(uArt,0));
  float screen = max(length(dx*texels),length(dy*texels));
  float diameter = max(span.x*texels.x,span.y*texels.y);
  float fade = smoothstep(.22,1.,diameter/max(1.,screen));
  if (fade<=0.) return samplePhoto(uv,dx,dy);
  float lod = log2(max(screen,diameter*1.34));
  vec4 soft = textureLod(uArt,uv,lod)*4.;
  for(int i=0;i<8;i++){
    float angle = float(i)*.785398163;
    soft += textureLod(uArt,uv+span*vec2(cos(angle),sin(angle)),lod);
  }
  soft *= 1./12.;
  if(fade>=1.) return soft;
  return mix(samplePhoto(uv,dx,dy),soft,fade);
}

vec4 imageAt(vec2 p, vec2 inset, vec2 bend, float foot, float blur) {
  if (!uHasArt || uMode == 1) return vec4(0.);
  vec2 scale = uImageScale;
  vec2 q = (p+bend*.48*inset/(inset+.01))/scale;
  float inside = smoothstep(-foot,foot,min(min2((.5-abs(q))*scale),min2(.5*uShape-inset-abs(p))));

  vec2 uv = rotate(-uRotation)*((p+bend)/scale) * uFlip + .5;
  vec4 a = diffusePhoto(uv,rotate(-uRotation)*vec2(uShape.x/uResolution.x/scale.x,0.),
                                rotate(-uRotation)*vec2(0.,uShape.y/uResolution.y/scale.y),blur);
  // Midtone lift and gentle saturation leave the black point and paper
  // white intact. User imports get a neutral grade.
  vec3 rgb = a.rgb / max(a.a,.0001);
  rgb += uGrade.x * 2.05 * rgb * (1.-rgb);
  // A smooth S-curve adds midtone contrast without clipping the endpoints.
  rgb += uGrade.z * 4. * (rgb-.5) * rgb * (1.-rgb);
  float gray = dot(rgb,vec3(.2126,.7152,.0722));
  a.rgb = clamp(mix(vec3(gray),rgb,1.+uGrade.y),0.,1.) * a.a;
  return a*inside;
}

// Infer shallow relief from a low-frequency version of the user's subject.
// The mip level is chosen in artwork coordinates, independent of export size.
void cubicBasis(float f, out vec4 w, out vec4 dw) {
  float g = 1.-f;
  w = vec4(g*g*g, 4.-6.*f*f+3.*f*f*f, 4.-6.*g*g+3.*g*g*g, f*f*f)/6.;
  dw = vec4(-.5*g*g, -2.*f+1.5*f*f, 2.*g-1.5*g*g, .5*f*f);
}
vec2 support(vec2 p) {
  if (!uHasArt || uMode == 1 || uContact <= 0.) return vec2(0.);
  vec2 pix = vec2(textureSize(uArt,0));
  int level = int(max(0.,floor(log2(min2(pix)*.039))));
  ivec2 size = textureSize(uArt,level);
  mat2 frame = rotate(-uRotation);
  vec2 uv = frame*(p/uImageScale)*uFlip+.5;
  vec2 grid = uv*vec2(size)-.5;
  ivec2 first = ivec2(floor(grid))-1;
  vec4 wx,wy,dx,dy;
  cubicBasis(fract(grid.x),wx,dx);
  cubicBasis(fract(grid.y),wy,dy);
  // Sample texels directly. Differentiating interpolated RGBA8 samples
  // caused horizontal stair steps in grazing reflections at high zoom.
  vec2 slope = vec2(0.);
  for (int j=0;j<4;j++) {
    for (int i=0;i<4;i++) {
      ivec2 at = clamp(first+ivec2(i,j),ivec2(0),size-1);
      vec3 rgb = texelFetch(uArt,at,level).rgb;
      float relief = dot(rgb,vec3(.24,.43,.13))+.2*max(max(rgb.r,rgb.g),rgb.b);
      slope += relief*vec2(dx[i]*wy[j],wx[i]*dy[j]);
    }
  }
  slope = transpose(frame)*(slope*uFlip*vec2(size)) / uImageScale;
  return .053*slope*uContact*smoothstep(0.,.065,min2(.5-abs(uv-.5)));
}

vec4 packageAt(vec2 p,vec2 material,vec2 fold,float remaining,float foot,vec4 depth);

void main() {
  vec2 uv = (uOrigin + vec2(gl_FragCoord.x,uTile.y-gl_FragCoord.y))/uResolution;
  vec2 p = (uv-.5)*uShape;
  float foot = .52*max(uShape.x/uResolution.x,uShape.y/uResolution.y);
  float edge = (uPreset == 0 || uPreset == 5) ? .066*uEdge : 0.;
  vec2 inset = vec2(edge);
  if (uPreset == 5) {
    inset.y += 1.8*edge;
    p.y -= 1.8*edge;
  }
  // Skip wrap shading on the original half. Keep the divider's entire
  // 2x2 derivative quad active so the last wrapped pixel stays filtered.
  float quadLeft = uOrigin.x + 2.*floor(gl_FragCoord.x*.5);
  if (uMode == 2 || uAmount == 0. || (!uLayer && quadLeft >= uSplit*uResolution.x)) {
    color = uLayer ? vec4(0.) : imageAt(p,inset,vec2(0.),foot,0.);
    return;
  }
  vec2 pos = (uv-.5)*uShape;
  float remaining;
  vec2 fold;
  vec4 depth;
  vec2 material = sculpt(pos,remaining,fold,depth);
  if (uPreset == 6) {
    vec4 bag = packageAt(p,material,fold,remaining,foot,depth);
    color = uLayer || uv.x < uSplit ? bag : imageAt(p,inset,vec2(0.),foot,0.);
    return;
  }
  float border = min2((.5-abs(uv-.5))*uShape);
  float rim = 1.-smoothstep(edge,edge+.13,border);
  float rough = 1.-uGloss;
  float fiber;
  vec2 contact = support(p);
  vec2 slope = filmSlope(material-.068*contact,fiber);
  float grain = noise(material*870.+uSeed).x;
  float pressure = noise(material*3.4 + uSeed.xy).x;
  float relax = .93+.43*pressure+.18*rim;
  float lift = uPreset == 0 ? .68 : uPreset == 1 ? .93 : .98;
  slope *= lift*relax*(1.27-.51*uTension);
  slope += .0015*grain;
  vec2 refraction;
  float compression = smoothstep(.0,.56,length(fold));
  slope = slope*(1.-.68*compression)+fold*(.76+.31*compression)-.82*contact;
  rough = mix(rough,min(1.,rough+.32+.15*pressure),compression);
  float shine = studio(pos,slope,rough,refraction);
  float soft = length(slope);
  float strain = smoothstep(.12,.66,soft);
  float glint = shine * (.83+.4*strain) * (uPreset == 0 ? .68 : uPreset == 5 ? .57 : .88);
  glint += fiber * (uPreset == 0 ? .49 : .73) * (1.-rough*.7)*smoothstep(.025,.126,fiber);
  if (uPreset == 1) {
    float gather = noise(material*3.3+uSeed.yx).x + .35*pressure;
    glint *= .29+1.04*smoothstep(-.44,.52,gather);
  }
  float ambient = rough*rough*(.027+.01*pressure);
  // The faint skirt is masked by a tight sheet in optical contact.
  glint *= .69+.56*smoothstep(-.66,.18,pressure+.59*strain);

  vec2 creases = vec2(0.);
  if (uPreset == 0 || uPreset == 5) {
    creases = tensionLines(material,foot);
  }
  float flatness;
  vec2 perimeter = seam(uv,pos,edge,foot,flatness);
  remaining *= 1.-flatness;
  float reflectance = (glint+creases.x)*remaining + ambient + perimeter.x;
  float energy = max(0.,reflectance*uAmount*(1.+grain*.041));
  float peak = .24+.096*smoothstep(.38,.87,soft);
  float alpha = min(energy,.58)+peak*(1.-exp(-max(0.,energy-.58)/peak));

  vec2 bend = refraction + creases.y*.013;
  float dimming = smoothstep(.52,1.04,soft)*.29 + .31*smoothstep(.066,.53,glint);
  float shadow = sat(remaining*(dimming+abs(creases.y)*.21)+perimeter.y+perimeter.x*.13);
  // Store attenuation in alpha so a transparent PNG also darkens the valleys
  // when composited on white paper. RGB is premultiplied throughout.
  vec4 film = vec4(uTint*alpha,alpha + sat(shadow*uAmount)*(1.-alpha));
  if (uLayer) { color = film; return; }
  vec4 art = imageAt(p,inset,bend*remaining*uAmount*uRefract,foot,0.);
  color = uv.x < uSplit ? film+art*(1.-film.a) : imageAt(p,inset,vec2(0.),foot,0.);
}
