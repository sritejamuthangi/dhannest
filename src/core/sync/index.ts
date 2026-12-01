/**
 * Opt-in multi-device sync (see docs/SYNC.md). Static exports are small: the change recorder
 * and the service facade. The engine (transport codec, compression, crypto) loads on demand.
 */
export * from './hlc';
export * from './merge';
export * from './ops';
export * from './recorder';
export * from './service';
