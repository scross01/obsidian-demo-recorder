// Stdout pollution: console.log during module evaluation corrupts the
// loader's JSON channel and must produce the hint error.
console.log('debug output from user script');

export default {
  id: 'polluted',
  title: 'polluted',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [],
};

console.log('trailing debug line');
