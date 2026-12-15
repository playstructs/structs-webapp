/**
 * Local preview of the pod deploy clips.
 * Open http://localhost:8080/?animation-lab
 * This boots an in-memory map and is not part of a normal session.
 */
export class AnimationLabMode {

  /**
   * @return {boolean}
   */
  static isActive() {
    const urlParams = new URLSearchParams(document.location.search);
    return urlParams.has('animation-lab');
  }
}
