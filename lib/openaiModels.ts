import type { Reasoning } from 'openai/resources/shared'

// Used by the workspace assistant and, unless OPENAI_MODEL is set, the cutter shape generator.
export const TEXT_MODEL = 'gpt-6-luna'

// gpt-6-luna is a reasoning model. Without this, reasoning would use up our small
// output limits, and the assistant would have to replay reasoning items between
// tool calls. openai 5.13.1 sends the value unchanged; only its types lack "none".
export const NO_REASONING = { effort: 'none' } as unknown as Reasoning

// Draws the cutter shape generator's silhouettes, unless OPENAI_IMAGE_MODEL is set.
export const IMAGE_MODEL = 'gpt-image-2.6-flare'
