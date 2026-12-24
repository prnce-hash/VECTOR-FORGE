/* Minimal CEP bridge for VectorForge AE. */
function CSInterface() {}
CSInterface.prototype.evalScript = function(script, callback) {
  if (window.__adobe_cep__ && window.__adobe_cep__.evalScript) {
    window.__adobe_cep__.evalScript(script, callback || function(){});
  } else if (callback) callback("CEP bridge unavailable.");
};
