use spacetimedb::{Identity, ReducerContext, ScheduleAt, SpacetimeType, Table, Timestamp};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};

// ---------------------------------------------------------------------------
// Custom types
// ---------------------------------------------------------------------------

#[derive(SpacetimeType, Clone, Debug, PartialEq)]
pub struct Position {
    pub x: u32,
    pub y: u32,
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/// Singleton: overall map dimensions (id always 0).
#[spacetimedb::table(accessor = map_config, public)]
pub struct MapConfig {
    #[primary_key]
    pub id: u32,
    pub width: u32,
    pub height: u32,
}

/// One row per tile.  walkable=false means wall/obstacle.
#[spacetimedb::table(accessor = map_tile, public)]
pub struct MapTile {
    #[primary_key]
    #[auto_inc]
    pub id: u64,
    pub x: u32,
    pub y: u32,
    pub walkable: bool,
}

/// One row per connected player.
#[spacetimedb::table(accessor = player, public)]
pub struct Player {
    #[primary_key]
    pub identity: Identity,
    pub x: u32,
    pub y: u32,
    pub name: String,
    pub sprite: String,
    /// `true` if this player is the current "pegador" (tagger).
    pub is_tagger: bool,
}

/// Full A* path stored for a player (client uses this to show the planned route).
#[spacetimedb::table(accessor = player_path, public)]
pub struct PlayerPath {
    #[primary_key]
    pub player_id: Identity,
    pub path: Vec<Position>,
}

/// Chat messages sent by players.
#[spacetimedb::table(accessor = chat_message, public)]
pub struct ChatMessage {
    #[primary_key]
    #[auto_inc]
    pub id: u64,
    pub sender_id: Identity,
    pub text: String,
    pub sent_at: Timestamp,
}

/// Scheduled tick that advances a player one step along their path.
#[spacetimedb::table(accessor = move_tick, scheduled(advance_player_movement))]
pub struct MoveTick {
    #[primary_key]
    #[auto_inc]
    pub scheduled_id: u64,
    pub scheduled_at: ScheduleAt,
    pub player_id: Identity,
    pub step_index: u32,
}

// ---------------------------------------------------------------------------
// Map layout (20 × 20)
// ---------------------------------------------------------------------------

const MAP_W: u32 = 20;
const MAP_H: u32 = 20;

/// Returns true for tiles that are walls in the initial layout.
fn is_wall(x: u32, y: u32) -> bool {
    // Border
    if x == 0 || y == 0 || x == MAP_W - 1 || y == MAP_H - 1 {
        return true;
    }
    // Interior obstacle blocks
    let obstacles: &[(u32, u32)] = &[
        // Top-left L-shape
        (3, 2),
        (4, 2),
        (5, 2),
        (3, 3),
        (3, 4),
        // Middle vertical bar
        (8, 2),
        (8, 3),
        (8, 4),
        (8, 5),
        // Middle-right cluster
        (13, 4),
        (14, 4),
        (15, 4),
        (15, 5),
        (15, 6),
        // Bottom-left block
        (3, 6),
        (4, 6),
        (5, 6),
        (6, 6),
        (7, 6),
        // Right vertical
        (16, 8),
        (16, 9),
        (16, 10),
        (16, 11),
        // Center island
        (9, 9),
        (10, 9),
        (11, 9),
        (9, 10),
        (9, 11),
        (10, 11),
        (11, 11),
        // Bottom cluster
        (5, 13),
        (6, 13),
        (7, 13),
        (12, 14),
        (13, 14),
        (14, 14),
        (12, 15),
        (5, 16),
        (6, 16),
    ];
    obstacles.contains(&(x, y))
}

// ---------------------------------------------------------------------------
// Lifecycle reducers
// ---------------------------------------------------------------------------

#[spacetimedb::reducer(init)]
pub fn init(ctx: &ReducerContext) {
    ctx.db.map_config().insert(MapConfig {
        id: 0,
        width: MAP_W,
        height: MAP_H,
    });

    for y in 0..MAP_H {
        for x in 0..MAP_W {
            ctx.db.map_tile().insert(MapTile {
                id: 0,
                x,
                y,
                walkable: !is_wall(x, y),
            });
        }
    }

    log::info!("Map initialised: {}x{}", MAP_W, MAP_H);
}

#[spacetimedb::reducer(client_connected)]
pub fn identity_connected(ctx: &ReducerContext) {
    // The first player to connect becomes the pegador (tagger).
    let any_tagger_exists = ctx.db.player().iter().any(|p| p.is_tagger);
    let is_tagger = !any_tagger_exists;

    ctx.db.player().insert(Player {
        identity: ctx.sender(),
        x: 1,
        y: 1,
        name: String::new(),
        sprite: String::new(),
        is_tagger,
    });
    log::info!(
        "Player connected: {:?} (tagger={})",
        ctx.sender(),
        is_tagger
    );
}

#[spacetimedb::reducer(client_disconnected)]
pub fn identity_disconnected(ctx: &ReducerContext) {
    let sender = ctx.sender();
    cancel_player_ticks(ctx, sender);

    // Check if the disconnecting player was the tagger.
    let was_tagger = ctx
        .db
        .player()
        .identity()
        .find(sender)
        .map(|p| p.is_tagger)
        .unwrap_or(false);

    if ctx.db.player_path().player_id().find(sender).is_some() {
        ctx.db.player_path().player_id().delete(sender);
    }
    if ctx.db.player().identity().find(sender).is_some() {
        ctx.db.player().identity().delete(sender);
    }

    // If the tagger left, assign the role to the first remaining player.
    if was_tagger {
        if let Some(next) = ctx.db.player().iter().next() {
            ctx.db.player().identity().update(Player {
                is_tagger: true,
                ..next
            });
            log::info!("Tagger left — new pegador: {:?}", ctx.sender());
        }
    }

    log::info!("Player disconnected: {:?}", sender);
}

// ---------------------------------------------------------------------------
// Profile reducer
// ---------------------------------------------------------------------------

#[spacetimedb::reducer]
pub fn set_player_profile(
    ctx: &ReducerContext,
    name: String,
    sprite: String,
) -> Result<(), String> {
    let player = ctx
        .db
        .player()
        .identity()
        .find(ctx.sender())
        .ok_or("Player not found")?;
    ctx.db.player().identity().update(Player {
        name,
        sprite,
        ..player
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Chat reducer
// ---------------------------------------------------------------------------

#[spacetimedb::reducer]
pub fn send_chat(ctx: &ReducerContext, text: String) -> Result<(), String> {
    let trimmed = text.trim().to_string();
    if trimmed.is_empty() {
        return Err("Empty message".to_string());
    }
    ctx.db.chat_message().insert(ChatMessage {
        id: 0,
        sender_id: ctx.sender(),
        text: trimmed,
        sent_at: ctx.timestamp,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Movement reducer
// ---------------------------------------------------------------------------

#[spacetimedb::reducer]
pub fn move_player_to(ctx: &ReducerContext, target_x: u32, target_y: u32) -> Result<(), String> {
    let sender = ctx.sender();
    let player = ctx
        .db
        .player()
        .identity()
        .find(sender)
        .ok_or("Player not found")?;

    // Build walkable grid
    let mut grid = vec![vec![false; MAP_H as usize]; MAP_W as usize];
    for tile in ctx.db.map_tile().iter() {
        if tile.x < MAP_W && tile.y < MAP_H {
            grid[tile.x as usize][tile.y as usize] = tile.walkable;
        }
    }

    // Validate target
    if target_x >= MAP_W || target_y >= MAP_H {
        return Err("Target out of bounds".to_string());
    }
    if !grid[target_x as usize][target_y as usize] {
        return Err("Target tile is not walkable".to_string());
    }

    let path = astar(&grid, player.x, player.y, target_x, target_y).ok_or("No path found")?;

    if path.is_empty() {
        return Ok(()); // already there
    }

    // Cancel existing movement
    cancel_player_ticks(ctx, sender);

    // Store/update path
    if ctx.db.player_path().player_id().find(sender).is_some() {
        ctx.db.player_path().player_id().update(PlayerPath {
            player_id: sender,
            path: path.clone(),
        });
    } else {
        ctx.db.player_path().insert(PlayerPath {
            player_id: sender,
            path: path.clone(),
        });
    }

    // Schedule first movement tick (200 ms)
    let first_tick = ctx.timestamp + std::time::Duration::from_millis(200);
    ctx.db.move_tick().insert(MoveTick {
        scheduled_id: 0,
        scheduled_at: ScheduleAt::Time(first_tick),
        player_id: sender,
        step_index: 0,
    });

    log::info!(
        "Path found: {} steps to ({},{})",
        path.len(),
        target_x,
        target_y
    );
    Ok(())
}

// ---------------------------------------------------------------------------
// Scheduled tick: advance player one step
// ---------------------------------------------------------------------------

#[spacetimedb::reducer]
pub fn advance_player_movement(ctx: &ReducerContext, job: MoveTick) -> Result<(), String> {
    let player_path = match ctx.db.player_path().player_id().find(job.player_id) {
        Some(p) => p,
        None => return Ok(()), // path was cancelled
    };

    let step = job.step_index as usize;

    if step >= player_path.path.len() {
        ctx.db.player_path().player_id().delete(job.player_id);
        return Ok(());
    }

    let pos = player_path.path[step].clone();

    // Move player
    if let Some(player) = ctx.db.player().identity().find(job.player_id) {
        ctx.db.player().identity().update(Player {
            x: pos.x,
            y: pos.y,
            ..player
        });
    }

    // --- Pique-pega: check for tag collision ---
    check_tag_collision(ctx, job.player_id);

    // Schedule next step or clean up
    if step + 1 < player_path.path.len() {
        let next_tick = ctx.timestamp + std::time::Duration::from_millis(200);
        ctx.db.move_tick().insert(MoveTick {
            scheduled_id: 0,
            scheduled_at: ScheduleAt::Time(next_tick),
            player_id: job.player_id,
            step_index: job.step_index + 1,
        });
    } else {
        ctx.db.player_path().player_id().delete(job.player_id);
    }

    Ok(())
}

// ---------------------------------------------------------------------------
// Pique-pega: tag collision detection
// ---------------------------------------------------------------------------

/// After a player moves, check if the tagger is on the same tile as any other
/// player. If so, the tagged player becomes the new pegador.
fn check_tag_collision(ctx: &ReducerContext, moved_player_id: Identity) {
    let moved = match ctx.db.player().identity().find(moved_player_id) {
        Some(p) => p,
        None => return,
    };

    // Collect all players on the same tile as the moved player.
    let colocated: Vec<Player> = ctx
        .db
        .player()
        .iter()
        .filter(|p| p.x == moved.x && p.y == moved.y && p.identity != moved.identity)
        .collect();

    if colocated.is_empty() {
        return;
    }

    if moved.is_tagger {
        // The tagger moved onto someone else's tile → tag the first one found.
        let tagged = &colocated[0];
        // Remove tagger status from the current pegador.
        let current_tagger = ctx.db.player().identity().find(moved.identity).unwrap();
        ctx.db.player().identity().update(Player {
            is_tagger: false,
            ..current_tagger
        });
        // Assign tagger to the tagged player.
        let victim = ctx.db.player().identity().find(tagged.identity).unwrap();
        ctx.db.player().identity().update(Player {
            is_tagger: true,
            ..victim
        });
        log::info!("TAG! {:?} tagged {:?}", moved.identity, tagged.identity);
    } else {
        // A non-tagger moved onto the tagger's tile → they get tagged.
        for other in &colocated {
            if other.is_tagger {
                // Remove tagger from old pegador.
                let old_tagger = ctx.db.player().identity().find(other.identity).unwrap();
                ctx.db.player().identity().update(Player {
                    is_tagger: false,
                    ..old_tagger
                });
                // The moved player becomes the new pegador.
                let new_tagger = ctx.db.player().identity().find(moved.identity).unwrap();
                ctx.db.player().identity().update(Player {
                    is_tagger: true,
                    ..new_tagger
                });
                log::info!(
                    "TAG! {:?} ran into pegador {:?}",
                    moved.identity,
                    other.identity
                );
                break;
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

fn cancel_player_ticks(ctx: &ReducerContext, player_id: Identity) {
    let tick_ids: Vec<u64> = ctx
        .db
        .move_tick()
        .iter()
        .filter(|t| t.player_id == player_id)
        .map(|t| t.scheduled_id)
        .collect();
    for id in tick_ids {
        ctx.db.move_tick().scheduled_id().delete(&id);
    }
}

// ---------------------------------------------------------------------------
// A* pathfinding
// ---------------------------------------------------------------------------

fn astar(
    grid: &[Vec<bool>],
    start_x: u32,
    start_y: u32,
    goal_x: u32,
    goal_y: u32,
) -> Option<Vec<Position>> {
    let w = grid.len() as u32;
    let h = if w > 0 { grid[0].len() as u32 } else { 0 };

    if start_x == goal_x && start_y == goal_y {
        return Some(vec![]);
    }

    // (f_cost, x, y)
    let mut open: BinaryHeap<(Reverse<u32>, u32, u32)> = BinaryHeap::new();
    let mut g_score: HashMap<(u32, u32), u32> = HashMap::new();
    let mut came_from: HashMap<(u32, u32), (u32, u32)> = HashMap::new();

    g_score.insert((start_x, start_y), 0);
    open.push((
        Reverse(heuristic(start_x, start_y, goal_x, goal_y)),
        start_x,
        start_y,
    ));

    let directions: [(i32, i32); 4] = [(0, -1), (0, 1), (-1, 0), (1, 0)];

    while let Some((_, cx, cy)) = open.pop() {
        if cx == goal_x && cy == goal_y {
            return Some(reconstruct_path(&came_from, cx, cy));
        }

        let current_g = *g_score.get(&(cx, cy)).unwrap_or(&u32::MAX);

        for (dx, dy) in directions {
            let nx = cx as i32 + dx;
            let ny = cy as i32 + dy;
            if nx < 0 || ny < 0 {
                continue;
            }
            let nx = nx as u32;
            let ny = ny as u32;
            if nx >= w || ny >= h {
                continue;
            }
            if !grid[nx as usize][ny as usize] {
                continue;
            }

            let tentative_g = current_g + 1;
            let best_g = *g_score.get(&(nx, ny)).unwrap_or(&u32::MAX);
            if tentative_g < best_g {
                came_from.insert((nx, ny), (cx, cy));
                g_score.insert((nx, ny), tentative_g);
                let f = tentative_g + heuristic(nx, ny, goal_x, goal_y);
                open.push((Reverse(f), nx, ny));
            }
        }
    }

    None
}

fn heuristic(x: u32, y: u32, gx: u32, gy: u32) -> u32 {
    x.abs_diff(gx) + y.abs_diff(gy)
}

fn reconstruct_path(
    came_from: &HashMap<(u32, u32), (u32, u32)>,
    mut x: u32,
    mut y: u32,
) -> Vec<Position> {
    let mut path = vec![Position { x, y }];
    while let Some(&(px, py)) = came_from.get(&(x, y)) {
        path.push(Position { x: px, y: py });
        x = px;
        y = py;
    }
    path.reverse();
    // Drop the start position (player is already there)
    if !path.is_empty() {
        path.remove(0);
    }
    path
}
