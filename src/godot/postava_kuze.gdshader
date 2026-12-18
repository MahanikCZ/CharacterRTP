// Kůže postavy z Character RTP: barva, lesk a póry jsou zapečené v texturách
// z editoru, stavy (zarudnutí, prochladnutí, červenání, únava, nemoc, pot)
// se tady počítají za běhu hry. Stejný model barvy jako v editoru:
// odraz = základ · exp(−(Δkrev·SH + Δkruhy·SD)), jen přírůstky oproti svěží kůži.
shader_type spatial;
render_mode blend_mix, cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D roughness_tex : hint_roughness_g, filter_linear_mipmap_anisotropic;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic;
// Oblasti (hlava): 1 = R nos, G tváře, B rty; 2 = R pod očima, G víčka, B čelo;
// 3 = R uši, G brada, B T-zóna. U těla se oblasti nepoužijí (is_head = false).
uniform sampler2D regions_1 : hint_default_black, filter_linear;
uniform sampler2D regions_2 : hint_default_black, filter_linear;
uniform sampler2D regions_3 : hint_default_black, filter_linear;
uniform bool is_head = true;
// Vrásky z mimiky (výška rýh): R zdvižené obočí, G zamračení, B úsměv. Síly nastavuje
// skript postava_kuze.gd podle tvarů výrazu (blend shapes), dají se zadat i ručně.
uniform sampler2D wrinkle_tex : hint_default_black, filter_linear_mipmap;
uniform float wrinkle_raise : hint_range(0.0, 1.0) = 0.0;
uniform float wrinkle_frown : hint_range(0.0, 1.0) = 0.0;
uniform float wrinkle_smile : hint_range(0.0, 1.0) = 0.0;
uniform float wrinkle_depth = 5.0; // stejná hloubka jako vrásky věkem zapečené z editoru

uniform float normal_strength : hint_range(0.0, 2.0) = 0.6;
// prosvítání světla kůží (uši, nos, prsty proti světlu)
uniform float subsurface : hint_range(0.0, 1.0) = 0.35;
uniform vec4 subsurface_color : source_color = vec4(0.9, 0.35, 0.25, 1.0);

// Stavy kůže, 0 = vůbec, 1 = naplno. Dají se měnit za běhu hry (animace, skript).
uniform float state_red : hint_range(0.0, 1.0) = 0.0;   // podrážděná
uniform float state_cold : hint_range(0.0, 1.0) = 0.0;  // prochladlá
uniform float state_blush : hint_range(0.0, 1.0) = 0.0; // červenání
uniform float state_tired : hint_range(0.0, 1.0) = 0.0; // unavená
uniform float state_sick : hint_range(0.0, 1.0) = 0.0;  // nemocná
uniform float state_sweat : hint_range(0.0, 1.0) = 0.0; // zpocená

const vec3 SH = vec3(0.04, 0.55, 0.42); // okysličená krev
const vec3 SD = vec3(0.22, 0.42, 0.18); // odkysličená krev (kruhy pod očima)

void fragment() {
	vec3 base = texture(albedo_tex, UV).rgb; // lineární (source_color)
	float rough = texture(roughness_tex, UV).g;
	float dh = 0.0, dd = 0.0, h_est = 0.42;
	if (is_head) {
		vec3 r1 = texture(regions_1, UV).rgb, r2 = texture(regions_2, UV).rgb, r3 = texture(regions_3, UV).rgb;
		float nose = r1.r, cheek = r1.g, lips = r1.b, under = r2.r, lids = r2.g, fore = r2.b;
		float ears = r3.r, chin = r3.g, tz = r3.b;
		h_est += 0.18 * cheek + 0.15 * nose + 0.2 * ears + 0.1 * lids + 1.0 * lips;
		dh += state_red * (0.65 * nose + 0.45 * cheek + 0.2 * chin + 0.2 * lids + 0.08);
		dh += state_cold * (0.7 * nose + 0.55 * ears + 0.3 * cheek);
		dh += state_blush * (0.5 * cheek + 0.2 * ears + 0.12 * nose);
		dd += state_tired * (0.35 * under + 0.12 * lids);
		dh += state_tired * 0.15 * lids;
		rough -= state_sweat * (0.18 + 0.15 * tz + 0.1 * fore);
	} else {
		dh += state_red * 0.05 + state_blush * 0.03;
		rough -= state_sweat * 0.18;
	}
	// bledost: ubude krve v celé kůži
	float pale = 0.3 * state_sick + 0.15 * state_tired + (is_head ? 0.0 : 0.2 * state_cold);
	dh -= pale * h_est;
	vec3 col = base * exp(-(dh * SH + dd * SD));
	vec3 nm = texture(normal_tex, UV).rgb;
	vec3 wk = vec3(wrinkle_raise, wrinkle_frown, wrinkle_smile);
	if (is_head && dot(wk, wk) > 0.0) {
		// výška rýh a její sklon (stejně jako normálová mapa z editoru: rozdíl o dva texely)
		vec2 px = 1.0 / vec2(textureSize(wrinkle_tex, 0));
		float g = dot(texture(wrinkle_tex, UV).rgb, wk);
		float gx = dot(texture(wrinkle_tex, UV + vec2(px.x, 0.0)).rgb - texture(wrinkle_tex, UV - vec2(px.x, 0.0)).rgb, wk);
		float gy = dot(texture(wrinkle_tex, UV + vec2(0.0, px.y)).rgb - texture(wrinkle_tex, UV - vec2(0.0, px.y)).rgb, wk);
		vec3 n = nm * 2.0 - 1.0;
		n.xy += wrinkle_depth * vec2(gx, -gy);
		nm = normalize(n) * 0.5 + 0.5;
		col *= 1.0 - 0.08 * min(1.0, g);
		rough += 0.04 * min(1.0, g);
	}
	col *= 1.0 - 0.12 * state_sick - 0.05 * state_cold;
	col *= pow(vec3(1.0, 0.985, 0.92), vec3(state_sick)); // nažloutlá
	ALBEDO = clamp(col, 0.0, 1.0);
	ROUGHNESS = clamp(rough, 0.15, 1.0);
	SPECULAR = 0.35;
	NORMAL_MAP = nm;
	NORMAL_MAP_DEPTH = normal_strength;
	SSS_STRENGTH = subsurface;
	SSS_TRANSMITTANCE_COLOR = subsurface_color;
	SSS_TRANSMITTANCE_DEPTH = 0.08;
	SSS_TRANSMITTANCE_BOOST = 0.1;
}
