// Native metre frame used by the Orange and Silver Strand guides. The courtyard
// centre and southeast frontage bearing were fitted to California's 2022 NAIP
// orthophoto at 32.680951 N, 117.178503 W. The model depicts the original hotel.
export type HotelPoint = [number, number];
const center:HotelPoint = [-1459.1, 3883.25];
export const hotelDelYaw = 57 * Math.PI / 180;
const cos = Math.cos(hotelDelYaw), sin = Math.sin(hotelDelYaw);

// Local +x faces the bay, +z faces the entrance. North is negative world Z.
export function hotelPoint(x:number, z:number):HotelPoint {
  return [center[0] + cos*x + sin*z, center[1] - sin*x + cos*z];
}

export const hotelBallroom = {x:-43, z:54, radius:21, height:36.576};
export const hotelCrownRoom = {x:34, z:49, yaw:Math.PI/4, length:48.8, width:18.3};
// Simplified projected roof outline and visible opening of the garden court.
// Curved ends retain the Ballroom pavilion and diagonal Crown Room wing.
const courtyard = [[-22.3,-37.5], [22.3,-37.5], [22.3,29.5], [17,32], [14.5,37.5], [-22.3,37.5]];
const footprint = [[-63.1,47.9],[-63.1,60.1],[-59.2,67.3],[-52.9,72.5],[-45.1,74.9],
  [-36.9,74.1],[-29.7,70.2],[-24.5,63.9],[-22.4,57.7],[20.3,57.7],[20.3,51.6],
  [23.7,51.6],[40.4,67.4],[44.8,68.6],[51,66],[53.6,59.8],[52.4,55.4],[41.6,43.7],
  [41.6,-54.6],[-41.6,-54.6],[-41.6,-50],[-45.1,-50],[-45.1,33.1],[-56.3,37.8]];

export const hotelDel = {
  name:"Hotel del Coronado", point:center,
  footprint: footprint.map(([x,z]) => hotelPoint(x,z)),
  courtyard: courtyard.map(([x,z]) => hotelPoint(x,z)),
  features: [
    {name:"Ballroom tower",point:hotelPoint(hotelBallroom.x,hotelBallroom.z),
      detail:"The red, conical 120-foot tower marks the ocean end of the historic hotel."},
    {name:"Crown Room",point:hotelPoint(hotelCrownRoom.x,hotelCrownRoom.z),
      detail:"The original dining room occupies the bay-side end of the entrance wing."},
    {name:"Entrance veranda",point:hotelPoint(-3,55),
      detail:"A covered porch with timber posts and railings faces southeast toward Glorietta Bay."},
    {name:"Garden courtyard",point:center,
      detail:"White timber wings surround a garden court about 150 by 250 feet."},
  ],
};
