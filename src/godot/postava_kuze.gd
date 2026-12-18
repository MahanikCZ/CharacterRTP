# Kůže postavy z Character RTP pro Godot 4.
# Použití: v Godotu otevři scénu postava.glb (nebo ji vlož do své scény) a
# na kořenový uzel postavy přetáhni tento skript. Při spuštění vymění
# materiály Kuze_telo, Kuze_hlava a Kuze_ruce za kůži se shaderem a stavy, které jdou
# měnit v Inspektoru i za běhu hry, např. postava.stav = "prochladla".
@tool
extends Node3D

## Stav kůže (preset). Síla se nastavuje posuvníkem pod ním.
@export_enum("svezi", "podrazdena", "prochladla", "cervenani", "unavena", "nemocna", "zpocena", "rozpalena") var stav: String = "svezi":
	set(v):
		stav = v
		_apply()
## Síla stavu 0 až 1 (dá se animovat, např. postupné červenání).
@export_range(0.0, 1.0, 0.01) var sila: float = 1.0:
	set(v):
		sila = v
		_apply()
## Prosvítání světla kůží (uši, nos, prsty proti světlu).
@export_range(0.0, 1.0, 0.01) var prosvitani: float = 0.35:
	set(v):
		prosvitani = v
		_apply()

const PRESETY := {
	"svezi": {},
	"podrazdena": {"state_red": 1.0},
	"prochladla": {"state_cold": 1.0},
	"cervenani": {"state_blush": 1.0},
	"unavena": {"state_tired": 1.0},
	"nemocna": {"state_sick": 1.0, "state_tired": 0.5},
	"zpocena": {"state_sweat": 1.0, "state_red": 0.3},
	"rozpalena": {"state_red": 0.6, "state_blush": 0.6, "state_sweat": 0.4},
}
const STAVY := ["state_red", "state_cold", "state_blush", "state_tired", "state_sick", "state_sweat"]
## Vrásky z mimiky podle tvarů výrazu: [zdvižené obočí, zamračení, úsměv].
## Stejná tabulka je v editoru (src/body/skintex.js).
const VRASKY_VYRAZU := {
	"happy": [0.0, 0.0, 0.7], "smile_wide": [0.0, 0.0, 1.0], "surprise": [1.0, 0.0, 0.0],
	"snarl": [0.0, 0.7, 0.4], "disgust": [0.0, 0.8, 0.3], "corners_down": [0.4, 0.4, 0.0],
	"squint": [0.0, 0.3, 0.8], "wink_left": [0.0, 0.0, 0.5], "wink_right": [0.0, 0.0, 0.5],
	"compress_face": [0.0, 1.0, 0.6], "stretch_face": [0.8, 0.0, 0.0],
}

## Vrásky z mimiky se počítají samy podle výrazu obličeje (tvarů Telo).
@export var vrasky_z_mimiky: bool = true

var _telo: MeshInstance3D
var _tvary := {}

var _mats: Array[ShaderMaterial] = []

func _ready() -> void:
	_setup()
	_apply()

func _dir() -> String:
	return (get_script() as Script).resource_path.get_base_dir()

func _setup() -> void:
	_mats.clear()
	var shader: Shader = load(_dir() + "/postava_kuze.gdshader")
	var regions := []
	for i in [1, 2, 3]:
		regions.append(load(_dir() + "/postava_kuze_oblasti_%d.png" % i))
	var vrasky: Texture2D = load(_dir() + "/postava_kuze_vrasky.png")
	for mesh in find_children("*", "MeshInstance3D", true, false):
		var mi := mesh as MeshInstance3D
		if mi.mesh == null:
			continue
		for s in mi.mesh.get_surface_count():
			var src := mi.mesh.surface_get_material(s)
			if src == null or not (src.resource_name in ["Kuze_telo", "Kuze_hlava", "Kuze_ruce"]):
				continue
			var std := src as BaseMaterial3D
			var m := ShaderMaterial.new()
			m.shader = shader
			m.resource_name = src.resource_name
			m.set_shader_parameter("albedo_tex", std.albedo_texture)
			m.set_shader_parameter("roughness_tex", std.roughness_texture)
			m.set_shader_parameter("normal_tex", std.normal_texture)
			var head: bool = src.resource_name == "Kuze_hlava"
			m.set_shader_parameter("is_head", head)
			if head:
				for i in 3:
					m.set_shader_parameter("regions_%d" % (i + 1), regions[i])
				m.set_shader_parameter("wrinkle_tex", vrasky)
				_telo = mi
			mi.set_surface_override_material(s, m)
			_mats.append(m)

func _process(_delta: float) -> void:
	if not vrasky_z_mimiky or _telo == null:
		return
	if _tvary.is_empty():
		for jmeno in VRASKY_VYRAZU:
			var i := _telo.find_blend_shape_by_name(jmeno)
			if i >= 0:
				_tvary[jmeno] = i
	var w := Vector3.ZERO
	for jmeno in _tvary:
		var a := _telo.get_blend_shape_value(_tvary[jmeno])
		if a > 0.0:
			var v: Array = VRASKY_VYRAZU[jmeno]
			w += Vector3(v[0], v[1], v[2]) * a
	w = w.clamp(Vector3.ZERO, Vector3.ONE)
	for m in _mats:
		m.set_shader_parameter("wrinkle_raise", w.x)
		m.set_shader_parameter("wrinkle_frown", w.y)
		m.set_shader_parameter("wrinkle_smile", w.z)

func _apply() -> void:
	var p: Dictionary = PRESETY.get(stav, {})
	for m in _mats:
		for k in STAVY:
			m.set_shader_parameter(k, float(p.get(k, 0.0)) * sila)
		m.set_shader_parameter("subsurface", prosvitani)
