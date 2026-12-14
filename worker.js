import { open, tick } from './lib/watch.js'
import { setTimeout as delay } from 'node:timers/promises'
const db = open()
while (true) {
  await tick(db)
  await delay(15000)
}
