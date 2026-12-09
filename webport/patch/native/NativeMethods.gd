# Web stand-in for the native NativeMethods class.
extends Reference

# Copies every property named in dst.property_list from src to dst.
func copy_state(src, dst):
	if src == null or dst == null:
		return
	for entry in dst.property_list:
		var name = entry
		if typeof(entry) == TYPE_DICTIONARY:
			name = entry.get("name", "")
		if name == "" or name == "property_list":
			continue
		dst.set(name, src.get(name))
