---
tags: [avatar-3d-dev]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

My three.js character's feet slide on the floor while it walks, and when it walks backward the arms swing on the same side as the legs. This is my animation code:

```js
function animate(t){
  const s = Math.sin(t * 6);
  leftThigh.rotation.x = s * 0.5;
  rightThigh.rotation.x = -s * 0.5;
  leftArm.rotation.x = -s * 0.4;
  rightArm.rotation.x = s * 0.4;
  character.position.z += speed * dt;
}
```

Fix it so it walks like a person in both directions.
