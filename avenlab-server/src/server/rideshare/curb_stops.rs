//! Designated pull-ups and pedestrian waiting areas on the installed Harbor Loop.
//! Coordinates are in metres at the surveyed pavement elevation.
#[derive(Clone, Copy)]
pub(crate) struct CurbStop {
    pub(crate) name: &'static str,
    pub(crate) vehicle: [f32; 3],
    curb: [f32; 3],
    along: [f32; 2],
}

impl CurbStop {
    /// The group stands in one row parallel to the curb. Numbering follows
    /// the passenger from waiting spot through seat assignment and exit.
    pub(crate) fn feet(self, index: usize, count: usize) -> [f32; 3] {
        let offset = (index as f32 - (count as f32 - 1.) / 2.) * 1.1;
        [
            self.curb[0] + self.along[0] * offset,
            self.curb[1],
            self.curb[2] + self.along[1] * offset,
        ]
    }

    pub(crate) fn exit(self, index: usize, count: usize) -> [f32; 3] {
        let [x, y, z] = self.feet(index, count);
        [x + 7.0 * self.along[0], y, z + 7.0 * self.along[1]]
    }

    pub(crate) fn facing_yaw(self) -> f32 {
        (self.vehicle[0] - self.curb[0]).atan2(self.vehicle[2] - self.curb[2])
    }
}

// Opposite ends of South Avenue stay on the same continuous strip of asphalt.
// The two aprons keep riders clear of service bays, recovery spaces and gates.
pub(crate) const STOPS: [CurbStop; 6] = [
    CurbStop {
        name: "West South Avenue",
        vehicle: [-330., 0., -278.8],
        curb: [-330., 0., -280.95],
        along: [1., 0.],
    },
    CurbStop {
        name: "Harbor Workshop forecourt",
        vehicle: [-399., 0.12, -291.],
        curb: [-399., 0.12, -294.5],
        along: [1., 0.],
    },
    CurbStop {
        name: "Tow yard east apron",
        vehicle: [-287., 0., -307.],
        curb: [-283.4, 0., -307.],
        along: [0., 1.],
    },
    CurbStop {
        name: "Helipad access",
        vehicle: [-458.9, 0.084375, 225.],
        curb: [-460.95, 0.084375, 225.],
        along: [0., 1.],
    },
    CurbStop {
        name: "North Shore Avenue",
        vehicle: [-165., 0., 278.8],
        curb: [-165., 0., 280.95],
        along: [-1., 0.],
    },
    CurbStop {
        name: "High Bridge approach",
        vehicle: [108., 0., -278.8],
        curb: [108., 0., -280.95],
        along: [1., 0.],
    },
];
