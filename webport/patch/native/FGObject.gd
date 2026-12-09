# Web stand-in for the game's native FGObject (the desktop game uses a compiled
# library that can't run in a browser). Based on the earlier web port's
# GDScript version. Uses floats, so results can differ slightly from the
# desktop game: fine for local play, but online games against desktop
# players or desktop replays may drift.
extends Reference

var id: = 0

var _position: = Vector2.ZERO
var _velocity: = Vector2.ZERO
var _facing: = 1
var _grounded: = true
var _snap_to_ground: = true
var _pushback: = 0.0

var _gravity: = 0.8
var _gravity_modifier: = 1.0
var _ground_friction: = 2.5
var _air_friction: = 0.2
var _max_ground_speed: = 15.0
var _max_air_speed: = 10.0
var _max_fall_speed: = 15.0

var fixed: = FixedMath.new()

func _num(value) -> float:
	match typeof(value):
		TYPE_STRING:
			return float(value)
		TYPE_INT, TYPE_REAL:
			return float(value)
		_:
			return float(str(value))

func _vel_str() -> Dictionary:
	return {
		"vel_x": fixed.mul(str(_velocity.x), "1"),
		"vel_y": fixed.mul(str(_velocity.y), "1"),
	}

func copy_to(other):
	other.id = id
	other._position = _position
	other._velocity = _velocity
	other._facing = _facing
	other._grounded = _grounded
	other._snap_to_ground = _snap_to_ground
	other._pushback = _pushback
	other._gravity = _gravity
	other._gravity_modifier = _gravity_modifier
	other._ground_friction = _ground_friction
	other._air_friction = _air_friction
	other._max_ground_speed = _max_ground_speed
	other._max_air_speed = _max_air_speed
	other._max_fall_speed = _max_fall_speed

func get_data() -> Dictionary:
	var velocity = _vel_str()
	var pos_x = int(round(_position.x))
	var pos_y = int(round(_position.y))
	return {
		"object_data": {
			"position_x": pos_x,
			"position_y": pos_y,
			"vel_x": velocity["vel_x"],
			"vel_y": velocity["vel_y"],
			"grounded": _grounded,
			"facing": "Left" if _facing < 0 else "Right",
		}
	}

func get_facing() -> Dictionary:
	return {
		("Left" if _facing < 0 else "Right"): true
	}

func set_facing(facing):
	_facing = - 1 if int(facing) < 0 else 1

func set_gravity(value):
	_gravity = _num(value)

func set_gravity_modifier(value):
	_gravity_modifier = _num(value)

func set_ground_friction(value):
	_ground_friction = max(_num(value), 0.0)

func set_air_friction(value):
	_air_friction = max(_num(value), 0.0)

func set_max_ground_speed(value):
	_max_ground_speed = max(_num(value), 0.0)

func set_max_air_speed(value):
	_max_air_speed = max(_num(value), 0.0)

func set_max_fall_speed(value):
	_max_fall_speed = max(_num(value), 0.0)

func set_position(x, y):
	_position = Vector2(int(x), int(y))
	update_grounded()

func set_position_str(x, y):
	_position = Vector2(_num(x), _num(y))
	update_grounded()

func set_x(x):
	_position.x = int(x)
	update_grounded()

func set_y(y):
	_position.y = int(y)
	update_grounded()

func set_vel(x, y):
	_velocity = Vector2(_num(x), _num(y))

func apply_force(x, y):
	_velocity += Vector2(_num(x), _num(y))

func apply_force_str(x, y):
	apply_force(x, y)

func apply_force_relative(x, y):
	apply_force(_num(x) * _facing, y)

func apply_force_relative_str(x, y):
	apply_force_relative(x, y)

func move_directly(x, y):
	_position += Vector2(_num(x), _num(y))
	update_grounded()

func move_directly_str(x, y):
	move_directly(x, y)

func move_directly_relative(x, y):
	move_directly(_num(x) * _facing, y)

func move_directly_relative_str(x, y):
	move_directly_relative(x, y)

func apply_x_fric(amount):
	var friction = max(_num(amount), 0.0)
	if abs(_velocity.x) <= friction:
		_velocity.x = 0.0
	else:
		_velocity.x -= friction * sign(_velocity.x)

func apply_y_fric(amount):
	var friction = max(_num(amount), 0.0)
	if abs(_velocity.y) <= friction:
		_velocity.y = 0.0
	else:
		_velocity.y -= friction * sign(_velocity.y)

func apply_fric():
	apply_x_fric(_ground_friction if _grounded else _air_friction)

func apply_grav():
	apply_grav_custom(_gravity, _max_fall_speed)

func apply_grav_custom(grav, fall_speed):
	if _grounded and _snap_to_ground:
		return
	_velocity.y += _num(grav) * _gravity_modifier
	_velocity.y = min(_velocity.y, _num(fall_speed))

func _apply_velocity(limit_speed: bool):
	_velocity.y = min(_velocity.y, _max_fall_speed)
	if limit_speed:
		var max_speed = _max_ground_speed if _grounded else _max_air_speed
		_velocity.x = clamp(_velocity.x, - max_speed, max_speed)
	_position += _velocity
	update_grounded()

func apply_forces():
	_apply_velocity(true)

func apply_forces_no_limit():
	_apply_velocity(false)

func reset_momentum():
	_velocity = Vector2.ZERO

func set_grounded(on):
	_grounded = on
	if _grounded and _snap_to_ground:
		_position.y = 0
		if _velocity.y > 0.0:
			_velocity.y = 0.0

func is_grounded():
	return _grounded

func set_snap_to_ground(on):
	_snap_to_ground = on
	if _snap_to_ground:
		update_grounded()

func get_snap_to_ground():
	return _snap_to_ground

func update_grounded():
	if _position.y >= 0.0:
		_grounded = true
		if _snap_to_ground:
			_position.y = 0
		if _velocity.y > 0.0:
			_velocity.y = 0.0
	else:
		_grounded = false

func add_pushback(pushback):
	_pushback += _num(pushback)

func apply_pushback(direction):
	if abs(_pushback) <= 1e-06:
		return
	move_directly(_pushback * int(direction), 0)
	_pushback = 0.0

func reset_pushback():
	_pushback = 0.0

func get_x_vel_int():
	return int(round(_velocity.x))

