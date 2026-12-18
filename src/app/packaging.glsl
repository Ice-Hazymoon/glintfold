// Loose packaging. Each tapered fold has a finite longitudinal span and
// differently inclined faces. Fold directions determine where the film pinches.
uniform sampler2D uPleats;
uniform vec2 uPouch; // image diffusion, surface grain

// Hash four neighbours together. A small repeated noise tile would become
// visible on flat artwork, while a warped grid can beat against export pixels.
float fineGrain(vec2 p) {
  vec2 at = p*3000.-.5;
  highp uvec2 cell = uvec2(ivec2(floor(at)));
  highp uvec4 x = cell.x + uvec4(0u,1u,0u,1u);
  highp uvec4 y = cell.y + uvec4(0u,0u,1u,1u);
  highp uvec4 bits = (x*0x9e3779b9u) ^ (y*0x7f4a7c15u) ^ uint(uSeed.y*4096.);
  bits = (bits ^ (bits>>16u))*0x7feb352du;
  bits = (bits ^ (bits>>15u))*0x846ca68bu;
  vec4 values = vec4(bits>>8u)*(1./16777216.)-.5;
  vec2 f = smoothstep(.24,.76,fract(at));
  vec2 rows = mix(values.xz,values.yw,f.x);
  return mix(rows.x,rows.y,f.y);
}

int cellRow(vec2 q) {
  ivec2 cell = min(ivec2(q*10.),ivec2(31));
  return cell.y*32+cell.x;
}

// Compress the sheet on one side of a crossing, opening the opposite
// side. Both the displacement and its derivative vanish at the boundary.
vec2 buckle(vec2 p, out mat2 jacobian) {
  vec2 q = mod(p,3.2);
  int row = cellRow(q);
  ivec2 counts = ivec2(texelFetch(uPleats,ivec2(0,row),0).xy);
  jacobian = mat2(1.);
  vec2 offset = vec2(0.);
  for(int i=0;i<counts.y;i++){
    vec4 node = texelFetch(uPleats,ivec2(1+2*counts.x+i,row),0);
    float inv = inversesqrt(dot(node.zw,node.zw));
    vec2 n = node.zw*inv;
    vec2 v = (q-node.xy)*inv;
    float fade = 1.-dot(v,v);
    if(fade<=0.) continue;
    float t = dot(v,n);
    float turn = sqrt(.000324+t*t);
    vec2 slip = (.46*n+.23*vec2(-n.y,n.x))*(.68+.32*smoothstep(12.5,22.,inv));
    offset += slip*((turn-.018)*fade*fade/inv);
    vec2 grad = fade*(n*(fade*t/turn)-4.*(turn-.018)*v);
    jacobian += outerProduct(slip,grad);
  }
  return p+offset;
}

vec2 pleats(vec2 p, vec2 lightDir, float pixel, out float height, out float edgeLight,
            out float occlusion, out vec2 fill, out float scatter, out vec3 grainFrame) {
  vec2 q = mod(p,3.2);
  int row = cellRow(q);
  int count = int(texelFetch(uPleats,ivec2(0,row),0).x);
  vec2 slope = vec2(0.);
  height = 0.;
  edgeLight = 0.;
  occlusion = 0.;
  grainFrame = vec3(0.);
  float total = 0.;
  float weightedRim = 0.;
  float compression = 0.;
  vec2 orientation = vec2(0.);
  float weight = 0.;
  vec2 topSlope = vec2(0.);
  float topRim = 0.;
  vec2 contact = vec2(0.);
  fill = vec2(0.);
  scatter = 0.;
  for(int i=0; i<count; i++) {
    vec4 span = texelFetch(uPleats,ivec2(1+2*i,row),0);
    vec2 v = q-span.xy;
    float inv = inversesqrt(dot(span.zw,span.zw));
    vec2 axis = span.zw*inv;
    float t = dot(axis,v)*inv;
    if(t<=0. || t>=1.) continue;
    vec4 profile = texelFetch(uPleats,ivec2(2+2*i,row),0);
    vec2 normal = vec2(-axis.y,axis.x);
    // The high point is biased toward one end of the seam; use a
    // rounded minimum of the two ramps for an uneven triangular facet.
    float skew = profile.w;
    float bias = .5+.405*skew;
    float a = t/bias, b = (1.-t)/(1.-bias);
    float k = .16+.29*abs(profile.y)*inv*15.;
    float h = max(0.,1.-abs(a-b)/k);
    float taper = min(a,b)-.25*k*h*h;
    float speed = inv*mix(-1./(1.-bias),1./bias,clamp(.5+.5*(b-a)/k,0.,1.));
    float bow = profile.y;
    float arc = 4.*t*(1.-t);
    float skewBow = .81+.21*skew;
    float d = dot(v,normal)-bow*mix(arc,taper,skewBow);
    float breadth = profile.x*mix(1.,.86,smoothstep(.023,.092,profile.x));
    float width = breadth*(.042+.958*taper);
    float wing = 1.+skew*sign(d)*.89;
    float r = d/(width*wing);
    if(abs(r)>=1.) continue;

    // Each shoulder approaches the base sheet at zero slope. One side
    // flattens into a glossy face, the other buckles back under it.
    // Both faces meet at the same height even at extreme asymmetry.
    // Round only the apex and keep height and slope zero at the base.
    float cap = .014+.034*(1.-uTension)+min(.062,.00053/width);
    float rounded = sqrt(r*r+cap*cap);
    float norm = sqrt(1.+cap*cap)+cap;
    float radius = (rounded-cap)*norm;
    float shoulder = 1.-radius;
    float plane = .6+.57*(wing-1.);
    // Thin packaging creases into planar facets. Let each face flatten
    // into the sheet over a short rounded shoulder, matching both
    // height and first derivative at the two ends of the transition.
    float roll = .21+.12*wing;
    float shoulderRamp = min(1.,shoulder/roll);
    float flatSlope = 1./(1.-.5*roll);
    float face = flatSlope*shoulderRamp*(shoulder-.5*roll*shoulderRamp);
    float facetMix = .77*smoothstep(.008,.057,profile.x);
    float z = mix(shoulder*shoulder*(1.+plane*radius),face,facetMix);
    float dz = mix(shoulder*(2.-plane+3.*plane*radius),flatSlope*shoulderRamp,facetMix);
    float gain = profile.z*mix(.1+1.52*uDetail,1.,smoothstep(.014,.05,profile.x));
    // The folded-under side carries less relief. Keep the fine ridges
    // around a pinch visible without reintroducing a broad reflection.
    float returnGain = mix(.46,.31,smoothstep(.009,.04,profile.x));
    gain *= mix(returnGain,1.,smoothstep(-.42,.12,skew+.2*sign(gain)));
    float amp = gain*breadth*taper;
    float rise = taper*(1.8-.8*taper);
    float amplitude = amp*rise;
    float dn = -amplitude*dz*r*norm/(rounded*width*wing);
    float bend = bow*mix((4.-8.*t)*inv,speed,skewBow);
    float dt = amp*speed*(3.6-2.4*taper)*z - dn*(bend+speed*.958*breadth*wing*r);
    vec2 gradient = -(normal*dn+axis*dt);
    slope += gradient;
    height += amplitude*z;
    // Measure scuffs in the frame of the most stressed face. At a tie,
    // fade out before switching directions, including at fold crossings.
    float stress = abs(gain)*rise*shoulder;
    scatter += stress*(1.-smoothstep(.02,.25,radius))
              + abs(dn)*(1.-smoothstep(.007,.064,width*wing));
    total += stress;
    if (stress>grainFrame.z) grainFrame = vec3(t/inv,d,stress);
    // Follow the bent ridge in material space. Its wide face returns soft
    // light while the narrow return lip only catches grazing light.
    vec2 direction = normalize(normal-axis*bend);
    float incidence = dot(direction,lightDir);
    float facing = incidence*sign(gain)*r/rounded;
    float facet = stress*shoulder*(.48+.52*wing);
    fill.x += facet*smoothstep(-.45,.85,facing);
    // Light pools immediately behind a ridge before tapering off down
    // the lit face. Keep the counter-slope in shade, even at crossings.
    float reflector = smoothstep(.21,.67,stress)*smoothstep(.21,.76,facing);
    fill.y += reflector*(1.-smoothstep(.045,.35,radius))*(.57+.43*wing);
    occlusion += max(0.,-gain)*taper*z+.57*facet*max(0.,-facing);
    float glint = smoothstep(.06,.61,abs(skew+.48-t))*(.22+.78*abs(incidence));
    float crest = spec(d,(.000235+width*.005)*(.56+glint),pixel);
    float lip = d+width*(1.-.89*abs(skew))*.22*skew;
    float rim = crest*(.16+1.6*glint) + spec(d,.004,pixel)*glint*.11
              + spec(lip,.00024,pixel)*glint*smoothstep(.27,.68,stress)*.22;
    rim *= abs(gain)*rise*smoothstep(0.,.23,shoulder);
    edgeLight += rim;
    weightedRim += rim*stress;
    // Doubled angles identify a ridge with its reverse. Parallel folds
    // reinforce one another, while transverse ones lose coherence.
    float nearRidge = stress*(1.-smoothstep(.01,.52,radius));
    compression += nearRidge;
    orientation += nearRidge*vec2(direction.x*direction.x-direction.y*direction.y,
                               2.*direction.x*direction.y);
    // A raised, stiff spine can cover the return of the neighbouring fold.
    // Weight continuously to avoid swapping the visible face at a tie.
    float load = nearRidge*(.8+.44*gain)*(.52+.48*smoothstep(.0,.075,profile.x));
    float w = sq(sq(load)*load);
    weight += w;
    topSlope += w*gradient;
    topRim += w*(rim+crest*stress*(.21+.43*abs(incidence)));
    float turn = facing+.23*sign(gain)*r/rounded;
    float band = shoulder*(1.-smoothstep(.03,.48,radius));
    contact += w*band*vec2(smoothstep(.03,.72,turn),smoothstep(.03,.72,-turn));
  }
  float crossed = (sq(compression)-dot(orientation,orientation))/(.021+sq(compression));
  float pinch = smoothstep(.008,.093,crossed)*smoothstep(.06,.32,compression);
  float invWeight = 1./max(1.e-10,weight);
  slope = mix(slope,topSlope*invWeight,.94*pinch);
  edgeLight *= .21+.79*weightedRim/max(.00001,edgeLight*total);
  edgeLight = mix(edgeLight,topRim*invWeight,pinch);
  contact *= pinch*invWeight;
  fill *= 1.-.59*pinch;
  fill.y += .24*contact.x;
  occlusion += .84*contact.y+.115*pinch;
  grainFrame.z = smoothstep(.0,.37,2.*grainFrame.z-total);
  return slope;
}

vec4 packageAt(vec2 p,vec2 material,vec2 fold,float remaining,float foot,vec4 depth) {
  mat2 frame = rotate(-uAngle-uVariation.x+.73);
  float scale = .58+1.03*uDensity;
  mat2 stretch = mat2(1.31-.68*uTension,0.,0.,.92+.34*uTension);
  mat2 J = stretch*frame;
  vec2 baseUV = J*material;
  mat2 D,E;
  vec2 broad = noiseGradient(baseUV*3.7+uSeed,D);
  vec2 detail = noiseGradient(baseUV*13.9-uSeed.yx,E);
  vec2 tooth = noise(baseUV*48.+uSeed.yx);
  vec2 q = scale*(baseUV+.020*broad+.0035*detail+.00039*tooth*uDetail);
  mat2 pin;
  vec2 crimp = noiseGradient(rotate(.49)*baseUV*vec2(2.6,4.1)+uSeed.yx,pin);
  float knot = crimp.x+.23*detail.y;
  float bendRadius = sqrt(.0009+knot*knot);
  vec2 kink = (knot/bendRadius)*transpose(pin)[0];
  q += .041*vec2(bendRadius,crimp.y);
  // Small folds change direction where the enclosing facet bends.
  float hinge = detail.x + .37*crimp.y;
  float hingeRadius = sqrt(.0036+hinge*hinge);
  q.y += .008*(hingeRadius-.44);
  float height, rim, occlusion, scatter;
  vec2 fill;
  vec3 grainFrame;
  vec2 lightDir = normalize(J*vec2(cos(uLight),sin(uLight)));
  mat2 bendFrame;
  q = buckle(q,bendFrame);
  vec2 slope = pleats(q,lightDir,max(footprint(q.x),footprint(q.y)),height,rim,occlusion,fill,scatter,grainFrame);
  slope = transpose(bendFrame)*slope;
  // Transport the normals along with the warped spines. Small ripples break
  // up the reflected light most where the sheet is already under stress.
  slope += (.074*transpose(D)+.04865*transpose(E))*slope;
  slope += .111*slope.y*(hinge/hingeRadius)*transpose(E)[0];
  slope += .041*rotate(-.49)*((slope.x*kink+slope.y*transpose(pin)[1])*vec2(2.6,4.1));
  vec2 swell = noise(baseUV*2.17-uSeed);
  vec2 normal = transpose(J)*(slope*(.73-.35*uTension)+.088*broad+.061*swell+.024*detail+.007*tooth*uDetail+.071*rotate(-.49)*kink);
  float pressed = sat(1.-depth.w-depth.z);
  normal = (normal*(1.-.57*pressed)+depth.xy)*remaining+fold-.16*support(p);
  float tilt = length(normal);
  vec3 n = normalize(vec3(normal,1.));
  vec2 ray = rotate(-uLight)*reflect(vec3(0.,0.,-1.),n).xy;

  // The softbox is broad on one side, with a narrow strip along its rim.
  float soft = 1.-uGloss;
  float focus = tilt+.136*ray.x+.067*ray.y+.051*detail.x;
  float spread = .018+.1*soft+footprint(focus);
  float lip = smoothstep(-.21,.65,ray.x+.48*ray.y-.16*broad.y+.16*tooth.x);
  float key = smoothstep(.35-spread,.59,focus)*(1.-smoothstep(.64,1.08,focus));
  float edge = spec(focus-.545,.005+.012*soft,footprint(focus));
  float bounce = spec(tilt-.5+.17*ray.x,.085+.02*soft,footprint(tilt));
  float strip = spec(tilt-.85-.2*ray.y,.014+.019*soft,footprint(tilt));
  float strength = key*(.018+.73*lip*lip)+.77*edge*lip+.09*bounce+.58*strip;
  strength *= (.17+1.25*uGloss)*max(.09,.62+.52*broad.y+.35*detail.x-.16*crimp.y);
  // The tight return near a crease spreads the softbox over a wider angle.
  // Suppress its duplicate reflection next to the fine ridge highlight.
  strength *= 1.-.72*smoothstep(.08,.72,scatter);
  float lightPatch = smoothstep(-.34,.49,detail.y-.28*broad.x+.17*tooth.x);
  float pool = fill.y*lightPatch*(.16+1.54*uGloss);
  strength += pool;
  float sharp = rim*max(.015,1.05+1.61*detail.y+.63*tooth.x)*(.29+2.31*uGloss)/(1.+2.5*strength);
  float sheen = .086+.059*broad.x+.037*detail.y+.03*ray.y+.054*line(focus-.36,.143);
  // Glancing faces reflect the broad light returned by the adjacent facet.
  float grazing = smoothstep(.72,1.52,tilt);
  sheen += grazing*(.104+.062*crimp.y+.04*detail.y);
  sheen += .29*fill.x/(1.+fill.x);
  float shadow = .38*occlusion+.12*smoothstep(.14,.68,tilt)+.14*sat(-ray.x);

  // Combine a broad depth field with the actual fold height. Defocus grows
  // toward the far margins and drops away where the sheet touches the print.
  float pressure = .32+.26*swell.x+.23*broad.y+.11*crimp.y+.12*detail.x;
  float relief = height*8.7*inversesqrt(1.+sq(height*16.));
  float gap = smoothstep(.1,.96,pressure + relief + .34*length(fold));
  float tiltBlur = smoothstep(.1,.36,abs(p.y/uShape.y+.057*crimp.x));
  gap = min(1.,length(vec2(gap,(.18+.16*swell.y)*tiltBlur)));
  gap = (depth.z + gap*depth.w)*remaining;
  float blur = .032*uPouch.x*uAmount*length(vec2(.101*remaining*(1.-pressed),gap*mix(.51,1.,gap)));
  vec2 bend = -.033*uRefract*normal*n.z*(.15+gap)*uAmount;

  // Grain belongs to the sheet. Its physical size and random phase stay
  // fixed across zoom levels, the split view, and supersampled export tiles.
  vec2 grainUV = (material+.015*broad)*1520.;
  vec2 grain = textureLod(uNoise,grainUV/256.,0.).xy +
               textureLod(uNoise,(rotate(.73)*grainUV*1.92+uSeed)/256.,0.).xy-1.;
  float micro = uPouch.y*grain.x*inversesqrt(1.+sq(foot*1940.));
  // A second, finer grain scatters light on both sides of the sheet.
  // Smooth its lattice edges and fade it as it falls below pixel size.
  float fine = fineGrain(material)*uPouch.y*inversesqrt(1.+sq(foot*4650.));
  vec2 local = grainFrame.xy+.00051*tooth;
  vec2 abrasion = noise(local*vec2(39.,640.)+uSeed);
  vec2 dust = noise(local*vec2(1150.,74.)-uSeed.yx);
  float scuff = smoothstep(.42,1.,abrasion.y+.31*tooth.x+.45*uPouch.y*grain.y);
  float scratch = smoothstep(.59,.97,dust.x+.17*tooth.y);
  float scars = scuff*smoothstep(.17,.88,detail.y)+scratch*smoothstep(.18,.92,detail.x);
  sharp += grainFrame.z*scars*uDetail*sat(.13+tilt)*(.29+.76*uGloss)*inversesqrt(1.+sq(foot*910.));
  float roughness = clamp(1.+.23*tooth.y+.11*abrasion.x*grainFrame.z,.6,1.4);
  // A faint diamond emboss catches light in small patches. Filter the
  // lattice in the deformed surface coordinates before it can alias.
  vec2 embossUV = q*260.;
  float fade = 1.-smoothstep(.13,.4,max(footprint(embossUV.x),footprint(embossUV.y)));
  vec2 stamp = cos(6.2831853*embossUV);
  float dots = sq(sq(.5+.5*stamp.x*stamp.y))-.165;
  float imprint = fade*dots*grainFrame.z*uPouch.y*smoothstep(.06,.57,tilt)*(.65+.35*tooth.y);
  float sparkle = (.79*micro+1.58*fine+1.06*imprint)*(.23+1.86*sqrt(strength)/(1.+.41*strength))*roughness;
  float energy = sheen+strength+sharp-.25*shadow;
  float coverage = uAmount*remaining*(1.-.56*pressed);

  // A linear-light pass (30%) followed by screen. Evaluate the endpoints
  // over black and white, so the same premultiplied layer works on any art.
  float exposure = 1.05+.59*coverage;
  float plate = 1.-exp(-max(0.,energy+sparkle)*exposure);
  // Scattering affects surface reflection more than transmitted light.
  float backing = 1.-exp(-max(0.,energy+.66*sparkle)*exposure);
  float reflected = plate+.30*(1.-plate)*max(0.,2.*plate-1.);
  float absorbed = .30*(1.-backing)*max(0.,1.-2.*backing);
  reflected = mix(reflected,smoothstep(.063,.94,reflected),.78);
  absorbed = mix(absorbed,smoothstep(0.,1.,absorbed),.48);
  float alpha = reflected*(1.-exp(-4.15*coverage));
  // Preserve the grain in the dark faces even where transmission bottoms out.
  float absorption = clamp(1.84*absorbed+.21*shadow-.062,.014,.365);
  float shade = clamp((absorption-.32*fine)*coverage,0.,.412*coverage);
  vec4 sheet = vec4(uTint*alpha,alpha+(1.-alpha)*shade);
  if(uLayer) return sheet;
  return sheet+imageAt(p,vec2(0.),bend,foot,blur)*(1.-sheet.a);
}
