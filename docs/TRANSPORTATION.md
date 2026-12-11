# Transportation

Open **Rides** at Pondside Shop and filter by horses, motorcycles, or owned rides. Choose a card to inspect the actual ride model with your avatar. Drag to rotate, use the zoom buttons to adjust the view, or reset the camera. The existing wallet funds purchases and ownership is saved with your inventory.

Open **Garage** from the HUD or press **B**. Choose an owned ride, set its colour or mark it as your favourite. Move away from the shop and other activity areas before summoning. Only one ride can be active per player. Stop on clear ground before dismounting or swapping rides.

| Desktop | Touch |
| --- | --- |
| WASD or arrow keys to drive and steer | Joystick to drive and steer |
| Hold Shift for full speed | Hold Boost while moving |
| Space to brake | Release the joystick to slow down |
| L to summon, mount or dismount | Summon in Garage, then use the contextual Mount or Dismount button |
| B to open Garage | Garage in the HUD menu |

Press **L** while mounted to dismount, or near your parked ride to mount. Otherwise, **L** summons your active ride, your favourite, or the first ride you own, in that order.

While mounted, the avatar stays in a fixed riding pose without walking, idle bobbing, or dancing. The horse or motorcycle continues to animate as it moves. Walking animation resumes after dismounting.

## Configuration and network

The shop configuration provides the six default rides with prices, colour palettes, top-speed multipliers, acceleration, braking, steering, collision clearance and seat height. `transportCooldownMs` controls the time between summons. Custom shop configurations can include entries in the `transport` slot.

`transport_summon`, `transport_mount`, `transport_dismount`, and `transport_recall` request actions. Mounted clients send bounded steering and throttle intent using `transport_input`. The server steps motion on the world tick and brakes when input stops arriving. Walking coordinates have no effect while mounted. Room snapshots include a single active ride for each owner, and clients reconstruct the model locally.

`transport_customize` validates colour choices and ownership, then saves the colour or favourite through the existing economy queue. Ownership and preferences survive restarts. Active vehicles are temporary room state and survive only within the existing reconnect grace period. Existing saves can acquire transportation without migration.

Mounted players can use the jukebox and shop; the ride brakes while either panel is open. Other incompatible gameplay activities still require dismounting. Mounting and summoning require a clear location and an idle player. The server checks pond and island boundaries, mapped props, other rides and players, and restricted activity areas. Mounted rides can pass through trees, the photobooth and shop areas, and over rocks. Summoning, mounting, and dismounting still check tree and rock clearance.
