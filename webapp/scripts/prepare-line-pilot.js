"use strict";
// Provision an unlinked menu only. Public menu selection stays in the existing version.
require("../line-pilot").prepare().then(result=>console.log(JSON.stringify(result))).catch(error=>{
  console.error(/^LINE (GET|POST) \w+ HTTP \d+$/.test(error.message)?error.message:"Private menu provisioning failed");
  process.exitCode=1;
});
