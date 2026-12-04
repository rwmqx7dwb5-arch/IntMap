// Two valid 1×1 RGB PNGs with equal lengths and identical tails after IDAT.
const prefix = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nG';
const tail = 'AAAATHRFWHRDb21tZW50AEltYWdlIGZpeHR1cmUgZm9yIGEgc2luZ2xlIGNvbG9yIHBpeGVsIG9ic2VydmVkIGJ5IHRoZSBBdGxhcyB3b3JrZXIuJViEvAAAAABJRU5ErkJggg==';
export const black = prefix + 'NgYGAAAAAEAAH2FzhV' + tail;
export const white = prefix + 'P4//8/AAX+Av4N70a4' + tail;
