import {mountU2Tune} from './legend-tune.js';
import {mountKeys, testLayout} from './legend-keys.js';
import {mountLights} from './legend-light.js';
import {mountTriggers} from './legend-triggers.js';

export {checkedLink} from './legend-link.js';

// The two editors share DOM IDs. Only the selected editor is attached to the page.
export function mountLegend(root, options, currentPage) {
  const run = task => tune.withDevice(task);
  const keys = mountKeys(document.getElementById('legendKeys'), run);
  const lights = mountLights(document.getElementById('legendLights'), run);
  const triggers = mountTriggers(document.getElementById('legendTriggers'), run);
  const tune = mountU2Tune(root, {
    ...options,
    watchKeys: () => currentPage() === 'legendKeys' && !document.hidden,
    onKeys: (device, source, trace) => keys.input(device, source, trace)
  });
  return {
    root, tune, testLayout,
    drain(page) {
      if(page==='legendTriggers')return triggers.drain();
      if(page==='legendLights')return lights.drain();
      return tune.drain();
    },
    sync(link, busy, page) {
      keys(link, busy, page === 'legendKeys');
      const galaxy = link?.stock ? null : link;
      lights(galaxy, busy, page === 'legendLights');
      triggers(galaxy, busy, page === 'legendTriggers');
    }
  };
}
