# Garage fleet trials

On private staging, open **Garage → Vehicle**. **Trucks** shows the Sierra and six work trucks. Choose a work truck and select **Drive at marina** to launch on supported ground. Sierra uses its existing garage and career options. **Air** offers both AH-64 variants, the Hornet Quadcopter and the Granad BA1000T. Select an aircraft and use **Fly at marina**. The trial keeps the player's saved main vehicle.

Alternatively, use **Social → Worlds → Harbor Flight & Marina → Enter Marina**. **Pause → Fleet** switches among six work trucks, two drones, two helicopters, three planes, and nine boats and ships. The server checks the requested road spawn, helipad, runway or berth. One player can use the saved test world at a time.

Choose **Boats and ships → Harbor RIB** to take the 8.05 m rigid inflatable boat out from its berth. Its inflatable hull, floor, and outboard come from one of the tenders aboard the Arleigh Burke. World Builder also offers the tender on its own for dockside placement.

## Flying a drone

| Input | Forward | Turn | Lift | Descend |
| --- | --- | --- | --- | --- |
| Default keyboard | W | A / D | B | Space |
| Controller | RT / R2 | Left stick | B / Circle | LT / L2 |
| Touch | Throttle | Steering control | Lift | Descend |

Lift off the pad before moving forward. Release the controls to slow into a level hover. Each drone’s flight model applies rotor thrust along its tilted body and uses the same server collision world as the helipad. Half a second without fresh pilot input releases held flight commands. Fresh input restores control.

The server replays cover takeoff, a turning flight, neutral hover, recovery and landing. A local WebSocket test also exercised input loss and reacquisition. Physical phone, physical controller and shared-client flight checks remain open.
