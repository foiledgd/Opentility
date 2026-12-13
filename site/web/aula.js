// Edition-specific AULA transports. Layout names never authorize USB writes.
(() => {
  'use strict';
  const adapters = () => [window.AulaStandard, window.AulaPro].filter(Boolean);
  window.AulaHID = Object.freeze({
    get filters() { return adapters().flatMap(adapter => adapter.filters); },
    matches(device) { return adapters().some(adapter => adapter.matches(device)); },
    async open(device) {
      const adapter = adapters().find(candidate => candidate.matches(device));
      if (!adapter) throw Error('This interface is not a supported AULA WIN controller.');
      return adapter.open(device);
    },
    supportsName(name) { return adapters().some(adapter => adapter.supportsName?.(name)); },
  });
})();
