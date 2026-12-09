# Web stand-in for the game's native FixedMath (the desktop game uses a compiled
# library that can't run in a browser). Based on the earlier web port's
# GDScript version. Uses floats, so results can differ slightly from the
# desktop game: fine for local play, but online games against desktop
# players or desktop replays may drift.
extends Reference

const PRECISION: = 1000000.0
const EPSILON: = 1e-06

func _abs_num(value: float) -> float:
	return value if value >= 0.0 else - value

func _round_num(value: float) -> float:
	return floor(value + 0.5) if value >= 0.0 else ceil(value - 0.5)

func _snap(value):
	var snapped = _round_num(float(value) * PRECISION) / PRECISION
	if _abs_num(snapped) < EPSILON:
		return 0.0
	return snapped

func _num(value) -> float:
	match typeof(value):
		TYPE_STRING:
			return float(value)
		TYPE_INT, TYPE_REAL:
			return float(value)
		_:
			return float(str(value))

func _str(value) -> String:
	var snapped = _snap(value)
	var text = "%0.6f" % snapped
	while "." in text and text.ends_with("0"):
		text = text.substr(0, text.length() - 1)
	if text.ends_with("."):
		text = text.substr(0, text.length() - 1)
	if text == "-0":
		return "0"
	return text

func _vec(x, y) -> Dictionary:
	return {
		"x": _str(x),
		"y": _str(y),
	}

func abs(a) -> String:
	return _str(_abs_num(_num(a)))

func add(a, b) -> String:
	return _str(_num(a) + _num(b))

func sub(a, b) -> String:
	return _str(_num(a) - _num(b))

func mul(a, b) -> String:
	return _str(_num(a) * _num(b))

func div(a, b) -> String:
	var divisor = _num(b)
	if divisor == 0.0:
		return "0"
	return _str(_num(a) / divisor)

func powu(a, b) -> String:
	return _str(pow(_num(a), int(b)))

func round(a) -> int:
	return int(_round_num(_num(a)))

func sign(a) -> int:
	var value = _num(a)
	if value > EPSILON:
		return 1
	if value < - EPSILON:
		return - 1
	return 0

func eq(a, b) -> bool:
	return _abs_num(_num(a) - _num(b)) < EPSILON

func lt(a, b) -> bool:
	return _num(a) < _num(b) - EPSILON

func le(a, b) -> bool:
	return _num(a) <= _num(b) + EPSILON

func gt(a, b) -> bool:
	return _num(a) > _num(b) + EPSILON

func ge(a, b) -> bool:
	return _num(a) >= _num(b) - EPSILON

func deg2rad(angle) -> String:
	return _str(_num(angle) * PI / 180.0)

func lerp_string(from_value, to_value, weight) -> String:
	return _str(lerp(_num(from_value), _num(to_value), _num(weight)))

func vec_add(x1, y1, x2, y2) -> Dictionary:
	return _vec(_num(x1) + _num(x2), _num(y1) + _num(y2))

func vec_sub(x1, y1, x2, y2) -> Dictionary:
	return _vec(_num(x1) - _num(x2), _num(y1) - _num(y2))

func vec_mul(x, y, amount) -> Dictionary:
	var scale = _num(amount)
	return _vec(_num(x) * scale, _num(y) * scale)

func vec_div(x, y, amount) -> Dictionary:
	var scale = _num(amount)
	if scale == 0.0:
		return _vec(0.0, 0.0)
	return _vec(_num(x) / scale, _num(y) / scale)

func vec_len(x, y) -> String:
	return _str(Vector2(_num(x), _num(y)).length())

func vec_dist(x1, y1, x2, y2) -> String:
	return _str(Vector2(_num(x1), _num(y1)).distance_to(Vector2(_num(x2), _num(y2))))

func normalized_vec(x, y) -> Dictionary:
	var vec = Vector2(_num(x), _num(y))
	if vec.length() <= EPSILON:
		return _vec(0.0, 0.0)
	vec = vec.normalized()
	return _vec(vec.x, vec.y)

func normalized_vec_times(x, y, amount) -> Dictionary:
	var vec = Vector2(_num(x), _num(y))
	if vec.length() <= EPSILON:
		return _vec(0.0, 0.0)
	vec = vec.normalized() * _num(amount)
	return _vec(vec.x, vec.y)

func rotate_vec(x, y, angle) -> Dictionary:
	var vec = Vector2(_num(x), _num(y)).rotated(_num(angle))
	return _vec(vec.x, vec.y)

func vec_to_angle(x, y) -> String:
	return _str(Vector2(_num(x), _num(y)).angle())

func angle_dist(from_angle, to_angle) -> String:
	var diff = _num(to_angle) - _num(from_angle)
	while diff > PI:
		diff -= PI * 2.0
	while diff < - PI:
		diff += PI * 2.0
	return _str(diff)


# ---- added for 1.11 ----

func floor(a) -> int:
	return int(floor(_num(a) + EPSILON))

func lerp_angle(from_angle, to_angle, weight) -> String:
	return _str(lerp_angle(_num(from_angle), _num(to_angle), _num(weight)))

func angle_to_vec(angle) -> Dictionary:
	var a = _num(angle)
	return _vec(cos(a), sin(a))

func int_map(value, from_min, from_max, to_min, to_max) -> int:
	var span = _num(from_max) - _num(from_min)
	if abs(span) <= EPSILON:
		return int(_num(to_min))
	return int(_num(to_min) + (_num(value) - _num(from_min)) * (_num(to_max) - _num(to_min)) / span)

func get_x_intercept(x1, y1, x2, y2) -> String:
	var dy = _num(y2) - _num(y1)
	if abs(dy) <= EPSILON:
		return _str(x1)
	return _str(_num(x1) - _num(y1) * (_num(x2) - _num(x1)) / dy)
