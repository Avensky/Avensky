//! Private titles and confirmed parking at installed residential bays.
use super::{
    model::{Profile, SocialData},
    world_resume::ResumeKind,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Residence {
    LoganHome,
    ImperialBeach,
}

impl Residence {
    pub const ALL: [Self; 2] = [Self::LoganHome, Self::ImperialBeach];

    pub fn id(self) -> &'static str {
        match self {
            Self::LoganHome => "logan_home",
            Self::ImperialBeach => "imperial_beach",
        }
    }
    pub fn marker(self) -> &'static str {
        match self {
            Self::LoganHome => "residence-logan-home-bay",
            Self::ImperialBeach => "residence-imperial-beach-bay",
        }
    }
    pub fn district(self) -> &'static str {
        match self {
            Self::LoganHome => "barrio_logan",
            Self::ImperialBeach => "imperial_beach",
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::LoganHome => "Logan home",
            Self::ImperialBeach => "Imperial Beach home",
        }
    }
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct BayPlacement {
    pub position: [f32; 3],
    pub yaw: f32,
    pub size: [f32; 3],
}

#[derive(Clone, Serialize, Deserialize)]
pub struct ResidenceTitle {
    pub owner: String,
    pub career: String,
    pub placement: BayPlacement,
    pub reserved: bool,
}

impl Profile {
    pub(crate) fn has_residential_career(&self, career: &str) -> bool {
        self.account.is_some()
            && (self.characters.contains_key(career)
                || (self.characters.is_empty()
                    && self.next_character_id.is_none()
                    && self.id == career))
    }
}

impl SocialData {
    pub(crate) fn clear_residence_checkpoint(&mut self, world: usize, home: Residence) {
        let Some(title) = self
            .authored
            .residences
            .get(&world)
            .and_then(|titles| titles.get(&home))
        else {
            return;
        };
        if let Some(profile) = self.profiles.get_mut(&title.owner) {
            if profile
                .world_resumes
                .get(&title.career)
                .is_some_and(|point| {
                    point.kind == ResumeKind::Garage
                        && point.world_id == world
                        && point.garage_id.as_deref() == Some(home.id())
                })
            {
                profile.world_resumes.remove(&title.career);
            }
        }
    }
}
