// Lets plain Node read the TypeScript files, both kinds: the services are ES modules, the phone
// app's files are not. "tsx/esm/api" alone reads only the first kind, and the app's words then
// fail to load (ERR_REQUIRE_CYCLE_MODULE, seen with Node 22.24 and 24.22).
import "tsx";
