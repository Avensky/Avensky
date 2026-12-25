use crate::hub::Hub;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use serde_json::{json, Value};
use std::{
    io::{Read, Write},
    net::{TcpListener, TcpStream},
};
struct Trial {
    p: PhysicsWorld,
    h: Hub,
    t: u64,
}
const X: f32 = 2991.384882;
const Z: f32 = 1611.136604;
impl Trial {
    fn new() -> Self {
        let mut file: crate::world::block_colliders::BlockColliderFile = serde_json::from_str(
            include_str!("assets/blocks/binational_practice_colliders.json"),
        )
        .unwrap();
        file.authored_layout = Some(
            serde_json::from_str(include_str!("../../scripts/logan-playtest/local.json")).unwrap(),
        );
        let bay =
            crate::server::alpha_sessions::prepare_logan_home(&mut file, "prefab-logan-home-05-1")
                .unwrap();
        let mut p = PhysicsWorld::from_editor_document(file).unwrap();
        crate::server::alpha_sessions::check_logan_driveway(&mut p, &bay).unwrap();
        p.spawn_vehicle_for_player("me".into(), [0.; 3], "brz", "red")
            .unwrap();
        p.query_pipeline.update(&p.colliders);
        let mut h = Hub::default();
        h.interact("me", None, "brz", 0, &mut p).unwrap();
        h.step(&p, 360);
        for i in 361..=390 {
            h.step(&p, i);
        }
        Self { p, h, t: 390 }
    }
    fn update(&mut self, m: &Value) -> Value {
        let mut msg = "";
        if m["reset"] == true {
            *self = Self::new();
        }
        let number = |k: &str| m[k].as_f64().unwrap_or(0.).clamp(-1., 1.) as f32;
        if m["enter"] == true {
            let target = self.h.walking("me").then_some("me");
            if let Err(e) = self
                .h
                .interact("me", target, "brz", self.t + 1, &mut self.p)
            {
                msg = e;
            }
        }
        for _ in 0..m["steps"].as_u64().unwrap_or(1).clamp(1, 6) {
            self.t += 1;
            if self.h.walking("me") {
                self.h.input(
                    "me",
                    serde_json::from_value(
                        json!({"x":number("x"),"z":number("z"),"run":m["run"]==true}),
                    )
                    .unwrap(),
                    self.t,
                );
                self.h.step(&self.p, self.t);
                if !self.h.walking("me") {
                    let car = self.p.vehicles.get_mut("me").unwrap();
                    car.powertrain.engine_requested = true;
                    car.handbrake = 1.;
                    car.brake = 1.;
                    for _ in 0..120 {
                        self.p.step(SIMULATION_DT);
                    }
                }
            } else {
                let v = self.p.vehicles.get_mut("me").unwrap();
                let body = &self.p.bodies[v.body];
                let s = body.linvel().norm();
                let local = body.translation().z - Z;
                let reverse = m["reverse"] == true;
                let wrong_way = reverse != (v.powertrain.gear < 0) && s > 0.3;
                let stop = m["brake"] == true
                    || wrong_way
                    || (!reverse && local >= 41.336)
                    || (reverse && local < 2.0);
                if !wrong_way {
                    v.cockpit.enabled = true;
                    v.cockpit.automatic = true;
                    v.cockpit.gear = if reverse { 7 } else { 1 };
                }
                v.powertrain.engine_requested = true;
                v.throttle =
                    if !stop && (m["go"] == true || reverse) && s < if reverse { 2.8 } else { 6.0 }
                    {
                        0.45
                    } else {
                        0.
                    };
                v.steer = number("steer");
                v.brake = if stop {
                    1.
                } else if v.throttle == 0. && s < 0.5 {
                    0.8
                } else {
                    0.
                };
                v.handbrake = 0.;
                self.p.step(SIMULATION_DT);
            }
        }
        let v = &self.p.vehicles["me"];
        let b = &self.p.bodies[v.body];
        let p = b.translation();
        let q = b.rotation().quaternion();
        let walk = self.h.feet("me").map(|[x, y, z]| [x - X, y, z - Z]);
        let local = [p.x - X, p.y, p.z - Z];
        let [x, y, z] = walk.unwrap_or(local);
        if y < -4. || x.abs() > 39. || z > 65. || z < -36. {
            *self = Self::new();
            let mut state = self.update(&json!({}));
            state["msg"] = json!("Survey edge reached. Back at the garage.");
            return state;
        }
        json!({"walk":walk,"car":local,"q":[q.i,q.j,q.k,q.w],"speed":b.linvel().norm(),"msg":msg,"steer":v.steer})
    }
}
const HOST: &str = "127.0.0.1:49273";
fn connect(mut stream: TcpStream) -> anyhow::Result<()> {
    stream.set_nodelay(true)?;

    let mut buf = [0; 8192];
    // TCP can split the request line before the WebSocket path.
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
    stream.set_read_timeout(Some(std::time::Duration::from_secs(5)))?;
    let n = loop {
        let count = stream.peek(&mut buf[..9])?;
        if count == 0 || std::time::Instant::now() >= deadline {
            return Ok(());
        }
        if count == 9 {
            break count;
        }
        std::thread::sleep(std::time::Duration::from_millis(5));
    };
    if buf[..n].starts_with(b"GET /sim ") {
        use tungstenite::handshake::server::{ErrorResponse, Request, Response};
        let mut ws = tungstenite::accept_hdr_with_config(
            stream,
            |req: &Request, res: Response| {
                if req
                    .headers()
                    .get("Origin")
                    .is_some_and(|v| v == "http://127.0.0.1:49273")
                    && req.headers().get("Host").is_some_and(|v| v == HOST)
                    && req.uri().path() == "/sim"
                {
                    Ok(res)
                } else {
                    let mut err = ErrorResponse::new(None);
                    *err.status_mut() = tungstenite::http::StatusCode::FORBIDDEN;
                    Err(err)
                }
            },
            Some(tungstenite::protocol::WebSocketConfig {
                max_message_size: Some(2048),
                max_frame_size: Some(2048),
                ..Default::default()
            }),
        )
        .map_err(|_| anyhow::anyhow!("Session closed"))?;
        ws.get_mut()
            .set_read_timeout(Some(std::time::Duration::from_secs(600)))?;
        let mut game = Trial::new();
        loop {
            let Ok(tungstenite::Message::Text(txt)) = ws.read() else {
                break;
            };
            let input: Value = serde_json::from_str(&txt)?;
            ws.send(tungstenite::Message::Text(game.update(&input).to_string()))?;
        }
        return Ok(());
    }
    let mut n = 0;
    while n < buf.len() {
        let k = stream.read(&mut buf[n..])?;
        if k == 0 {
            return Ok(());
        }
        n += k;
        if buf[..n].windows(4).any(|s| s == b"\r\n\r\n") {
            break;
        }
    }
    let req = std::str::from_utf8(&buf[..n])?;
    if !req
        .lines()
        .any(|l| l.eq_ignore_ascii_case("Host: 127.0.0.1:49273"))
    {
        return Ok(());
    }
    let (path, kind) = match req.split_whitespace().nth(1).unwrap_or("") {
        "/" => ("index.html", "text/html; charset=utf-8"),
        "/app.js" => ("app.js", "text/javascript"),
        "/home.glb" => ("home.glb", "model/gltf-binary"),
        "/brz.glb" => ("brz.glb", "model/gltf-binary"),
        "/draco/draco_wasm_wrapper.js" => ("draco/draco_wasm_wrapper.js", "text/javascript"),
        "/draco/draco_decoder.wasm" => ("draco/draco_decoder.wasm", "application/wasm"),
        "/draco/draco_decoder.js" => ("draco/draco_decoder.js", "text/javascript"),
        _ => {
            stream.write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n")?;
            return Ok(());
        }
    };
    let mut file = std::fs::File::open(
        std::env::current_exe()?
            .parent()
            .unwrap()
            .join("client")
            .join(path),
    )?;
    write!(stream,"HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nCross-Origin-Resource-Policy: same-origin\r\nX-Frame-Options: DENY\r\nConnection: close\r\n\r\n",file.metadata()?.len())?;
    std::io::copy(&mut file, &mut stream)?;
    Ok(())
}
pub fn start() -> anyhow::Result<()> {
    if std::env::args().any(|s| s == "--self-test") {
        let mut trial = Trial::new();
        let mut snap = trial.update(&json!({}));
        let start = snap["walk"].clone();
        for (tx, tz) in [
            (37., 100.5),
            (62., 100.5),
            (63., 102.),
            (86., 102.),
            (86., 72.),
            (96., 72.),
            (86., 72.),
            (86., 102.),
            (63., 102.),
            (62., 100.5),
            (37., 100.5),
            (
                68. + start[0].as_f64().unwrap() / 0.3048,
                70. + start[2].as_f64().unwrap() / 0.3048,
            ),
        ] {
            for tick in 0..310 {
                let dx = (tx - 68.) * 0.3048 - snap["walk"][0].as_f64().unwrap();
                let dz = (tz - 70.) * 0.3048 - snap["walk"][2].as_f64().unwrap();
                let d = dx.hypot(dz);
                if d < 0.095 {
                    break;
                }
                assert!(tick < 309, "walk blocked at {tx} {tz}");
                snap = trial.update(&json!({"x":dx/d,"z":dz/d,"run":true}));
            }
        }
        for _ in 0..20 {
            trial.update(&json!({}));
        }
        println!("Walked from garage past pool into house and back");

        let mut state = trial.update(&json!({"enter":true}));
        println!("Enter: {state}");
        for _ in 0..360 {
            state = trial.update(&json!({"steps":3,"go":true}));
        }
        println!("Stopped: {state}");
        assert!(
            state["walk"].is_null() && (41.0..51.).contains(&state["car"][2].as_f64().unwrap())
        );
        for _ in 0..100 {
            state = trial.update(&json!({"steps":3,"reverse":true}));
        }
        println!("Reverse: {state}");
        assert!(state["car"][2].as_f64().unwrap() < 40.);
        let fresh = trial.update(&json!({"reset":true}));
        assert_eq!(fresh["walk"], start);
        println!("Restart OK");
        return Ok(());
    }
    let listener = TcpListener::bind(HOST)?;
    println!("Logan Heights | Private local playtest\nOpen http://{HOST}/ in Edge or Chrome. Close this window to stop.");
    for s in listener.incoming() {
        let stream = s?;
        std::thread::spawn(move || {
            let _ = connect(stream);
        });
    }
    Ok(())
}
