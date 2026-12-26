// Runs inside Maestro: asks the stand-in for the world outside the phone and keeps the answer for the next step,
// as a person would read a code in her email and then type it.
var answer = http.get(ASK);
if (!answer.ok) throw new Error(ASK + " answered " + answer.status);
output[KEEP] = answer.body;
