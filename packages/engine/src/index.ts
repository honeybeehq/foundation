/**
 * foundation-engine — public API surface (integrator-owned wiring).
 * Modules stay import-light: render/serve pull in playwright/http lazily via
 * their own entry points; importing the root never starts a browser.
 */
export * from './types.js'
export { overrideTarget, resolveOverrideTarget, definitionLayers, swapAttributes, validateInstanceOverrides } from './components/overrides.js'
export { componentSelection, validateComponentSets } from './components/variants.js'
export { parseDocument } from './parse/index.js'
export { validateDocument } from './validate/index.js'
export { projectDocument } from './project/index.js'
export { bakeDocument, bakeEditorDocument, bakeEditorComponent } from './bake/index.js'
export { createChain, prepareChain, loadChain, mintAnnotationId, emptyActivityPage } from './chain/index.js'
export type { FdnChain } from './chain/index.js'
// Wave 3 (SPEC 13a-iv, API.md "chain exchange") — additive barrel export only;
// implementation lives entirely in src/chain/ (see exchange.ts).
export { exportBlobs, importBlobs, mergeChains } from './chain/index.js'
export type { OverlapReport } from './chain/index.js'
export { freezeDocument, verifyFrozen, thawFrozen } from './freeze/index.js'
export { applyPatch, diffPatch, normalizeDocument } from './patch/index.js'
export type { PatchError, PatchErrorCode, PatchResult } from './patch/index.js'
export { invertOp, indexNodes } from './chain/model.js'
export { stableStringify } from './chain/util.js'

export { validateTokenCollections } from './tokens/index.js'
export { stateStyleLookup, validateStateStyles } from './state-styles.js'
export { planInstanceSwap, assertInstanceAcyclic } from './components/swap.js'

export { detachInstance } from './components/detach.js'

export * from './artboards/index.js'

export { mintNodeId } from './node-id.js'
export { LOCK_ATTR, lockRefusal } from './locks.js'
export type { LockRefusal } from './locks.js'
export * from './assets/index.js'
