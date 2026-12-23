export const TASK_TYPES = {
  RAID: 'RAID',
  BUILD: 'BUILD',
  MINE: 'MINE',
  REFINE: 'REFINE',
};

/** Extraction and refinement, solved one step per UTC day. */
export const ORE_TASK_TYPES = [TASK_TYPES.MINE, TASK_TYPES.REFINE];
