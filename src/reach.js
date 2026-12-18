import { Quaternion, Vector3 } from 'three';

// Moves a bone without moving what it hangs from. All points and turns here are in the scene's space.
const S = new Vector3(), E = new Vector3(), W = new Vector3(), E2 = new Vector3(), dir = new Vector3(), bend = new Vector3();
const a1 = new Vector3(), a2 = new Vector3(), q = new Quaternion(), q2 = new Quaternion();

// Points the bone's own axes the way `turn` says.
export function face(bone, turn) {
  bone.quaternion.copy(bone.parent.getWorldQuaternion(q2).invert().multiply(turn));
  bone.updateMatrixWorld(true);
}
// Turns the bone by `by`, on top of how it stands now.
export const turnBy = (bone, by) => face(bone, q.copy(by).multiply(bone.getWorldQuaternion(q2)));
const swing = (bone, from, to) => turnBy(bone, q.setFromUnitVectors(from.normalize(), to.normalize())); // direction from → to

// Bends an arm so that its wrist is at `to`: the elbow stays on the side it already bends to.
export function reach(upper, fore, wrist, to) {
  upper.getWorldPosition(S); fore.getWorldPosition(E); wrist.getWorldPosition(W);
  const a = E.distanceTo(S), b = W.distanceTo(E), d = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, to.distanceTo(S)));
  dir.subVectors(to, S).normalize();
  bend.subVectors(E, S).addScaledVector(dir, -dir.dot(a1.subVectors(E, S))).normalize();
  const x = (a * a - b * b + d * d) / (2 * d);
  E2.copy(S).addScaledVector(dir, x).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - x * x)));
  swing(upper, a1.subVectors(E, S), a2.subVectors(E2, S));
  wrist.getWorldPosition(W);
  swing(fore, a1.subVectors(W, E2), a2.subVectors(to, E2));
}
