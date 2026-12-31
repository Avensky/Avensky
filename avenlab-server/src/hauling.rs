use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Bay {
    Main,
    Bulk,
}

#[derive(Deserialize)]
pub(crate) struct Offer {
    pub id: String,
    pub required: u32,
    pub target_liters: u32,
    pub rate: u32,
    pub bay: Bay,
}

static OFFERS: LazyLock<Vec<Offer>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets/marina-hauling-contracts.json"))
        .expect("valid marina hauling contract catalog")
});

pub(crate) fn offer(id: &str) -> Option<&'static Offer> {
    OFFERS.iter().find(|offer| offer.id == id)
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Career {
    pub completed: u32,
    pub delivered_liters: u64,
    pub active: Option<Order>,
    pub last_receipt: Option<Receipt>,
}

impl Career {
    pub(crate) fn is_empty(&self) -> bool {
        self.completed == 0 && self.active.is_none() && self.last_receipt.is_none()
    }

    pub(crate) fn accept(&mut self, offer: &Offer, id: String) -> Result<(), &'static str> {
        if self.completed < offer.required {
            return Err("Complete more hauling contracts to unlock this order.");
        }
        if let Some(order) = &self.active {
            return if order.offer == offer.id {
                Ok(())
            } else {
                Err("Complete or cancel your current hauling contract first.")
            };
        }
        self.active = Some(Order {
            id,
            offer: offer.id.clone(),
            bay: offer.bay,
            target_liters: offer.target_liters,
            rate: offer.rate,
            liters: 0,
            sequence: 0,
        });
        Ok(())
    }

    /// Returns a new balance only for a fresh, consecutive delivery on this
    /// exact contract. A replay leaves the receipt and balance untouched.
    pub(crate) fn settle(
        &mut self,
        drop: &Delivery,
        cash: u64,
    ) -> Result<Option<u64>, &'static str> {
        let Some(order) = self.active.as_mut().filter(|order| order.id == drop.order) else {
            return Ok(None);
        };
        if order.sequence.checked_add(1) != Some(drop.sequence) || drop.liters == 0 {
            return Ok(None);
        }
        let next_liters = order
            .liters
            .checked_add(drop.liters)
            .ok_or("Hauling volume is full.")?;
        let earnings = |liters: u32| u64::from(liters) * u64::from(order.rate) / 1000;
        let avb = earnings(next_liters) - earnings(order.liters);
        let balance = cash
            .checked_add(avb)
            .ok_or("The AvenBits balance is full.")?;
        let complete = next_liters >= order.target_liters;
        order.liters = next_liters;
        order.sequence = drop.sequence;
        self.delivered_liters = self.delivered_liters.saturating_add(u64::from(drop.liters));
        self.last_receipt = Some(Receipt {
            order: order.id.clone(),
            offer: order.offer.clone(),
            sequence: drop.sequence,
            liters: drop.liters,
            avb,
            complete,
        });
        if complete {
            self.completed = self.completed.saturating_add(1);
            self.active = None;
        }
        Ok(Some(balance))
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct Order {
    pub id: String,
    pub offer: String,
    pub bay: Bay,
    pub rate: u32,
    pub target_liters: u32,
    pub liters: u32,
    pub sequence: u32,
}

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct Receipt {
    pub order: String,
    pub offer: String,
    pub sequence: u32,
    pub liters: u32,
    pub avb: u64,
    pub complete: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Delivery {
    pub profile: String,
    pub career: String,
    pub order: String,
    pub sequence: u32,
    pub liters: u32,
}

#[derive(Clone)]
pub(crate) struct Claim {
    pub player: String,
    pub profile: String,
    pub career: String,
    pub order: Order,
}

impl Claim {
    pub(crate) fn delivery(&self, liters: u32) -> Option<Delivery> {
        Some(Delivery {
            profile: self.profile.clone(),
            career: self.career.clone(),
            order: self.order.id.clone(),
            sequence: self.order.sequence.checked_add(1)?,
            liters,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn deliver(id: &str, sequence: u32, liters: u32) -> Delivery {
        Delivery {
            profile: "player".into(),
            career: "slot".into(),
            order: id.into(),
            sequence,
            liters,
        }
    }

    #[test]
    fn hauling_pays_exact_volume_once_and_promotes_at_two_and_five_orders() {
        let mut career = Career::default();
        let mut balance = 0;
        let basic = offer("marina-fill").unwrap();
        let bulk = offer("aggregate-bulk").unwrap();
        let priority = offer("priority-aggregate").unwrap();
        assert!(career.accept(bulk, "".into()).is_err());
        for index in 0..2 {
            let id = format!("basic-{index}");
            career.accept(basic, id.clone()).unwrap();
            let drop = deliver(&id, 1, 550);
            balance = career.settle(&drop, balance).unwrap().unwrap();
            assert_eq!(career.settle(&drop, balance), Ok(None));
        }
        assert_eq!(balance, 220);
        assert_eq!(career.completed, 2);
        assert!(career.accept(priority, "".into()).is_err());
        for index in 0..3 {
            let id = format!("bulk-{index}");
            career.accept(bulk, id.clone()).unwrap();
            let partial = deliver(&id, 1, 550);
            balance = career.settle(&partial, balance).unwrap().unwrap();
            assert_eq!(career.settle(&partial, balance), Ok(None));
            assert!(!career.last_receipt.as_ref().unwrap().complete);
            balance = career
                .settle(&deliver(&id, 2, 550), balance)
                .unwrap()
                .unwrap();
        }
        assert_eq!(career.completed, 5);
        assert_eq!(balance, 220 + 302 * 3);
        career.accept(priority, "priority".into()).unwrap();
        assert_eq!(career.settle(&deliver("wrong", 1, 2000), balance), Ok(None));
        assert!(
            career
                .settle(&deliver("priority", 1, 2000), u64::MAX)
                .is_err()
        );
        assert_eq!(career.active.as_ref().unwrap().sequence, 0);
    }
}
