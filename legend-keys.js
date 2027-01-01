import {createLegendMappingPort} from './legend-native-protocol.js';
import {legendBridgeFamily} from './u2-codec.js?v=48';
import {mountLegendNativeMapping} from './legend-native-ui.js';
export {testLayout} from './legend-native-ui.js';

// Mapping and diagnostics share the same USB pipe on Galaxy. A factory
// controller has a dedicated session and no Galaxy polling to suspend.
export function mountKeys(root, withDevice) {
  let current = null;
  const ui = mountLegendNativeMapping(root, async (session, job) => {
    function execute(link) {
      if (!session || current !== session || session.link !== link || !link.opened ||
          (session.numbered && !link.writable)) throw Error('Controller connection changed. Please reload.');
      return job(session.port);
    }
    return session.numbered ? withDevice(execute) : execute(session.link);
  });
  function sync(link, locked, shown) {
    if (current?.link !== (link ?? undefined)) {
      current?.control.abort();
      current = null;
      if (link) {
        const control = new AbortController();
        const numbered = !link.stock;
        const bridgeTag = link.snapshot?.extension.tag;
        const fullBridge = numbered && ['LC5','LC6','LC7'].includes(legendBridgeFamily(bridgeTag));
        const keyboardBridge = fullBridge || (numbered && bridgeTag === 'LC4');
        const port = createLegendMappingPort(link.raw, {
          numbered, keyboardBridge, fullBridge, bridgeTag, signal:control.signal
        });
        current = {link, raw:link.raw, numbered, bridgeTag, port, control, keyboardBridge, fullBridge};
      }
    }
    ui.sync(current, locked || (current?.numbered && !link.writable), shown);
  }
  sync.input = (link, source, trace) => {
    if (current?.link === link) ui.input(trace, source);
  };
  return sync;
}
