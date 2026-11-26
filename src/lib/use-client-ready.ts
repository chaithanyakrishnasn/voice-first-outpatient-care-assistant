"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const ready = () => true;
const server = () => false;

export function useClientReady() {
  return useSyncExternalStore(subscribe, ready, server);
}
