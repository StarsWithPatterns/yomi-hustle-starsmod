# Stand-in for Godot's Thread on the web. The browser engine here has no
# threads, so start() runs the function right away on the main thread and
# wait_to_finish() returns its result. The loader swaps `Thread.new()` in the
# game's scripts for this class.
extends Reference

var _result = null
var _active = false
var _id = ""

func start(instance: Object, method: String, userdata = null, _priority = 1) -> int:
	if _active:
		return ERR_ALREADY_IN_USE
	if instance == null or not instance.has_method(method):
		return ERR_INVALID_PARAMETER
	_active = true
	_id = str(get_instance_id())
	var args = []
	if userdata != null or _wants_argument(instance, method):
		args = [userdata]
	_result = instance.callv(method, args)
	# GDScriptFunctionState means the function yielded; treat it as finished.
	return OK

func _wants_argument(instance: Object, method: String) -> bool:
	for m in instance.get_method_list():
		if m.name == method:
			return m.args.size() - m.default_args.size() >= 1
	return false

func is_active() -> bool:
	return _active

func is_alive() -> bool:
	return false

func get_id() -> String:
	return _id

func wait_to_finish():
	_active = false
	var r = _result
	_result = null
	return r
