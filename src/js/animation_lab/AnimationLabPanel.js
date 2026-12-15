/**
 * Starts one build so the pod clip can be watched. The rest of a match is unchanged.
 */
export class AnimationLabPanel {

  /**
   * @param {GameState} gameState
   * @param {StructManager} structManager
   * @param {import('./AnimationLabWorld').AnimationLabWorld} world
   */
  constructor(gameState, structManager, world) {
    this.gameState = gameState;
    this.structManager = structManager;
    this.world = world;
  }

  mount() {
    if (document.getElementById('animation-lab-panel')) {
      return;
    }

    const style = document.createElement('style');
    style.textContent = `
      #animation-lab-panel {
        position: fixed;
        top: 12px;
        right: 12px;
        z-index: 10000;
        width: 260px;
        padding: 12px;
        background: rgba(8, 18, 28, 0.94);
        color: #d7e6ea;
        border: 1px solid #2f6f78;
        font: 12px/1.4 sans-serif;
      }
      #animation-lab-panel h2 {
        margin: 0 0 8px;
        font-size: 14px;
        color: #7dfff2;
      }
      #animation-lab-panel label {
        display: block;
        margin: 8px 0 2px;
      }
      #animation-lab-panel select {
        width: 100%;
        box-sizing: border-box;
      }
      #animation-lab-panel button {
        margin-top: 10px;
        padding: 4px 8px;
        cursor: pointer;
      }
      #animation-lab-status {
        min-height: 2.4em;
        margin-top: 8px;
      }
    `;
    document.head.appendChild(style);

    const root = document.createElement('aside');
    root.id = 'animation-lab-panel';
    root.innerHTML = `
      <h2>Pod deploy</h2>
      <label for="animation-lab-type">Unit</label>
      <select id="animation-lab-type"></select>
      <label for="animation-lab-ambit">Ambit</label>
      <select id="animation-lab-ambit"></select>
      <label for="animation-lab-slot">Slot</label>
      <select id="animation-lab-slot">
        <option value="0">0</option>
        <option value="1">1</option>
        <option value="2">2</option>
        <option value="3">3</option>
      </select>
      <div><button type="button" id="animation-lab-build">Build</button></div>
      <div id="animation-lab-status">Pick a unit and build it. The closed pod loops for two minutes, then opens. Scroll that tile off screen to see the opening in the bubble.</div>
    `;
    document.body.appendChild(root);
    this.root = root;

    this.fillTypes();
    root.querySelector('#animation-lab-type').addEventListener('change', () => this.syncAmbits());
    root.querySelector('#animation-lab-build').addEventListener('click', () => this.build());
    this.syncAmbits();
  }

  fillTypes() {
    const select = this.root.querySelector('#animation-lab-type');
    const types = this.world.structTypes.slice().sort((a, b) => a.type.localeCompare(b.type));
    select.innerHTML = types.map(structType =>
      `<option value="${structType.id}">${structType.type}</option>`
    ).join('');
  }

  selectedType() {
    const id = this.root.querySelector('#animation-lab-type').value;
    return this.world.getStructTypeById(id);
  }

  syncAmbits() {
    const structType = this.selectedType();
    const ambitSelect = this.root.querySelector('#animation-lab-ambit');
    const ambits = structType?.possible_ambit_array || [];
    ambitSelect.innerHTML = ambits.map(ambit =>
      `<option value="${ambit}">${ambit}</option>`
    ).join('');

    const slot = this.root.querySelector('#animation-lab-slot');
    slot.disabled = !!structType?.is_command;
    if (structType?.is_command) {
      slot.value = '0';
    }
  }

  build() {
    const structType = this.selectedType();
    const ambit = this.root.querySelector('#animation-lab-ambit').value;
    const slot = Number(this.root.querySelector('#animation-lab-slot').value);
    if (!structType || !ambit) {
      return;
    }
    const id = this.world.initiateBuild(structType.id, ambit, slot);
    this.root.querySelector('#animation-lab-status').textContent =
      `Building ${structType.type} in ${ambit} slot ${slot}. The closed pod loops for two minutes, then opens.`;
    return id;
  }
}
