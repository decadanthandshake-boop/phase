//QWEN written code is clearly marked. Primarily used for tasks where math was more than I could resolve without help.
//QWEN was also consulted when planning the overall structure of the code.
// Configs
const cfg = {
    w: 1280, h: 800,
    arena: 300,
    ring: 380,
    player_spd: 100,
    player_radius: 8,
    player_hp: 100, player_dmg: 10,
    player_rate: 2,
    player_bullet_spd: 400,
    player_pierce: 0,
    spawn_time: 1500,
    circ: {
        r: 8,
        hp: 20,
        dmg: 10,
        xp: 1,
        spd: 0.7
    },
    tri: {
        r: 9,
        hp: 30,
        dmg: 10,
        xp: 3,
        spd: 0.3,
        fire_rate: 0.5,
        shotDmg: 8,
        shotSpd: 200
    },
    triLvl: 3,
    sq: {
        r: 8,
        hp: 40,
        dmg: 15,
        xp: 3,
        spd: 1.0,
        orbit_dist: 64
    },
    sqLvl: 5,

    knockback_spd: 800,
    player_invuln_time: 500,
    xp_first: 5, xp_step: 3,
    lvl_boost: 1.05,
}

// A list of upgrades you get when you level up.
// Heavily based off of work cited in biblio.
const upgrade_list = [
    {
        name: 'Health',
        desc: '+20 max HP',
        apply: player_tank => {
            player_tank.maxHp += 20
            player_tank.hp += 20
        }
    },
    {
        name: 'Speed',
        desc: '+10% move speed',
        apply: player_tank => player_tank.spd *= 1.1
    },
    {
        name: 'Damage',
        desc: '+20% damage',
        apply: player_tank => player_tank.dmg *= 1.2
    },
    {
        name: 'Attack speed',
        desc: '+15% fire rate',
        apply: player_tank => player_tank.rate *= 1.15
    },
    {
        name: 'Pierce',
        desc: 'Bullets go through +1 enemy',
        apply: player_tank => player_tank.pierce++
    }
]

// Your personal leaderboard. Will change this if I improve the game, should probably track level instead, with time being a negative.
let best_time_list = []

// Time formatting.
function timeStr(ms) {
    let sec = Math.floor(ms / 1000)
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
}

class Play extends Phaser.Scene {
    constructor() {
        super('play')
    }

    // Initialization
    create() {
        this.makeTex()
        this.drawArena()
        this.makeTank()
        this.keys = this.input.keyboard.addKeys('W,A,S,D,SPACE,P')
        this.player_shots = []
        this.player_gun_countdown = 0
        this.lvl = 1
        this.mobs = []
        this.spawn_countdown = cfg.spawn_time
        this.enemy_shots = []
        this.xp = 0
        this.xp_need = cfg.xp_first
        this.run_time = 0

        this.bars = this.add.graphics()
        this.hpTxt = this.add.text(30, 40, '', {
            fontSize: '16px',
            color: '#ffffff'
        })
        this.lvlTxt = this.add.text(30, 110, '', {
            fontSize: '20px',
            color: '#ffffff'
        })
        this.xpTxt = this.add.text(30, 152, '', {
            fontSize: '14px',
            color: '#aaaaaa'
        })
        this.timeTxt = this.add.text(30, 210, '', {
            fontSize: '28px',
            color: '#ffffff'
        })
        this.topTxt = this.add.text(cfg.w - 30, 40, '', {
            fontSize: '18px',
            color: '#ffffff',
            align: 'right',
            lineSpacing: 8
        }).setOrigin(1, 0)
        this.drawGui()
        this.drawTop()
        this.input.keyboard.on('keydown-P', () => this.togglePause())
        this.showStart()
    }

    // Our main game loop
    update(now, dt) {
        if (this.state != 'play') return
        this.run_time += dt
        this.moveAndAim(dt)
        this.shoot(dt)
        this.updateShots(dt)
        this.spawn(dt)
        for (let e of this.mobs) {
            if (e.kind == 'circ') this.moveCircle(e, dt)
            if (e.kind == 'tri') this.moveTri(e, dt)
            if (e.kind == 'sq') this.moveSquare(e, dt)
            e.x += e.knock_x * dt / 1000
            e.y += e.knock_y * dt / 1000
            e.knock_x *= 0.9
            e.knock_y *= 0.9
        }
        this.noStack()
        for (let e of this.mobs.slice()) {
            if (Phaser.Math.Distance.Between(e.x, e.y, cfg.w / 2, cfg.h / 2) < cfg.arena - e.r) e.inside = true
            if (e.inside) this.keepIn(e, cfg.arena - e.r)
            if (Phaser.Math.Distance.Between(e.x, e.y, this.player_tank.x, this.player_tank.y) < e.r + cfg.player_radius) this.touched(e)
        }
        this.moveEnemyShots(dt)
        this.player_tank.alpha = this.time.now < this.player_tank.invuln_time ? 0.4 : 1
        this.drawGui()
    }

    // Draw player stats
    drawGui() {
        let player_tank = this.player_tank
        let g = this.bars
        g.clear()
        g.fillStyle(0x333333)
        g.fillRect(30, 64, 200, 12)
        g.fillRect(30, 138, 200, 8)
        g.fillStyle(0x44dd66)
        g.fillRect(30, 64, 200 * Math.max(0, player_tank.hp) / player_tank.maxHp, 12)
        g.fillStyle(0x44aaff)
        g.fillRect(30, 138, 200 * this.xp / this.xp_need, 8)
        this.hpTxt.setText('HP  ' + Math.ceil(Math.max(0, player_tank.hp)) + ' / ' + player_tank.maxHp)
        this.lvlTxt.setText('Level ' + this.lvl)
        this.xpTxt.setText(this.xp + ' / ' + this.xp_need + ' xp')
        this.timeTxt.setText(timeStr(this.run_time))
    }

    // Draw the leaderboard
    drawTop() {
        let lines = ['Top times']
        for (let i = 0; i < 3; i++) lines.push((i + 1) + '.  ' + (best_time_list[i] != null ? timeStr(best_time_list[i]) : '--'))
        this.topTxt.setText(lines.join('\n'))
    }

    // Prep character textures
    makeTex() {
        let g = this.add.graphics()

        g.fillStyle(0xffffff)
        g.fillRect(14, 8, 14, 4)
        g.fillStyle(0x44aaff)
        g.fillCircle(14, 10, 8)
        g.generateTexture('tank', 28, 20)
        g.clear()

        g.fillStyle(0xff4444)
        g.fillCircle(8, 8, 8)
        g.generateTexture('circ', 16, 16)
        g.clear()

        g.fillStyle(0xffcc00)
        g.fillTriangle(18, 9, 0, 0, 0, 18)
        g.generateTexture('tri', 18, 18)
        g.clear()

        g.fillStyle(0xaa66ff)
        g.fillRect(0, 0, 16, 16)
        g.generateTexture('sq', 16, 16)
        g.clear()

        g.fillStyle(0xffffff)
        g.fillCircle(3, 3, 3)
        g.generateTexture('shot', 6, 6)
        g.clear()

        g.fillStyle(0xff8800)
        g.fillCircle(3, 3, 3)
        g.generateTexture('enemy_shot', 6, 6)

        g.destroy()
    }

    // Drawing the arena
    drawArena() {
        let cx = cfg.w / 2
        let cy = cfg.h / 2
        let g = this.add.graphics()
        
        //QWEN
        for (let r = cfg.arena; r < cfg.ring; r += 2) {
            let alpha = 1 - (r - cfg.arena) / (cfg.ring - cfg.arena)
            g.lineStyle(2, 0x3a2a4a, alpha * 0.6)
            g.strokeCircle(cx, cy, r)
        }
        for (let i = 0; i < 900; i++) {
            let ang = Math.random() * Math.PI * 2
            let r = Phaser.Math.Between(cfg.arena, cfg.ring)
            g.fillStyle(0x6a4a8a, Math.random() * 0.5)
            g.fillCircle(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 1.5)
        }
        g.fillStyle(0x10141c)
        g.fillCircle(cx, cy, cfg.arena)
        //QWEN-end
        g.lineStyle(1, 0xffffff, 0.8)
        g.strokeCircle(cx, cy, cfg.arena)
    }

    // Player spawn
    makeTank() {
        let player_tank = this.add.image(cfg.w / 2, cfg.h / 2, 'tank')
        player_tank.rotation = -Math.PI / 2
        player_tank.hp = cfg.player_hp
        player_tank.maxHp = cfg.player_hp
        player_tank.spd = cfg.player_spd
        player_tank.dmg = cfg.player_dmg
        player_tank.rate = cfg.player_rate
        player_tank.pierce = cfg.player_pierce
        player_tank.invuln_time = 0
        this.player_tank = player_tank
    }

    // Point tank towards mouse, wasd moves relative to mouse position.
    // Originally, I had the tank turn left and right with A and D, and move forward and backward with W and S. I used qwen to change it so that the tank always faces the mouse, because aiming with A and D wasn't fun.
    moveAndAim(dt) {
        let k = this.keys
        let player_tank = this.player_tank
        let sec = dt / 1000
        let mouse = this.input.activePointer
        //QWEN
        player_tank.rotation = Phaser.Math.Angle.Between(player_tank.x, player_tank.y, mouse.worldX, mouse.worldY)
        //QWEN-end
        let fwd = 0
        let side = 0
        if (k.W.isDown) fwd += 1
        if (k.S.isDown) fwd -= 1
        if (k.D.isDown) side += 1
        if (k.A.isDown) side -= 1
        //QWEN
        let len = Math.hypot(fwd, side)
        if (len > 0) {
            fwd /= len
            side /= len
        }
        
        let cos = Math.cos(player_tank.rotation)
        let sin = Math.sin(player_tank.rotation)
        player_tank.x += (cos * fwd - sin * side) * player_tank.spd * sec
        player_tank.y += (sin * fwd + cos * side) * player_tank.spd * sec
        //QWEN-end
        this.keepIn(player_tank, cfg.arena - cfg.player_radius)
    }
    // Check collision for the arena wall
    keepIn(thing, max_r) {
        let cx = cfg.w / 2
        let cy = cfg.h / 2
        let d = Phaser.Math.Distance.Between(cx, cy, thing.x, thing.y)
        if (d > max_r) {
            //QWEN
            thing.x = cx + (thing.x - cx) / d * max_r
            thing.y = cy + (thing.y - cy) / d * max_r
            //QWEN-end
        }
    }

    // Player attack
    shoot(dt) {
        this.player_gun_countdown -= dt
        if (this.keys.SPACE.isDown && this.player_gun_countdown <= 0) {
            this.fireGun()
            this.player_gun_countdown = 1000 / this.player_tank.rate
        }
    }

    // Player attack animation (basic attack, I have ideas to add more later)
    fireGun() {
        let player_tank = this.player_tank
        let b = this.add.image(player_tank.x + Math.cos(player_tank.rotation) * 14, player_tank.y + Math.sin(player_tank.rotation) * 14, 'shot')
        b.vx = Math.cos(player_tank.rotation) * cfg.player_bullet_spd
        b.vy = Math.sin(player_tank.rotation) * cfg.player_bullet_spd
        b.pierce_left = player_tank.pierce
        b.hit_list = []
        this.player_shots.push(b)
    }

    // Bullet ai
    updateShots(dt) {
        let sec = dt / 1000
        let cx = cfg.w / 2
        let cy = cfg.h / 2
        this.player_shots = this.player_shots.filter(b => {
            b.x += b.vx * sec
            b.y += b.vy * sec
            if (Phaser.Math.Distance.Between(cx, cy, b.x, b.y) > cfg.arena) {
                b.destroy()
                return false
            }
            for (let e of this.mobs) {
                if (b.hit_list.includes(e)) continue
                if (Phaser.Math.Distance.Between(b.x, b.y, e.x, e.y) < e.r + 3) {
                    if (this.hitEnemy(b, e)) {
                        b.destroy()
                        return false
                    }
                }
            }
            return true
        })
    }

    // Enemy hit behavior
    hitEnemy(b, e) {
        b.hit_list.push(e)
        e.hp -= this.player_tank.dmg
        if (e.hp <= 0) {
            this.killIt(e)
            this.addXp(e.xp)
        } else {
            // QWEN
            e.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL)
            this.time.delayedCall(80, () => e.clearTint())
            // QWEN-end
        }
        b.pierce_left--
        return b.pierce_left < 0
    }

    // Destroy an enemy
    killIt(e) {
        e.destroy()
        this.mobs = this.mobs.filter(other => other != e)
    }

    // Adding xp to the player
    addXp(amount) {
        this.xp += amount
        if (this.xp >= this.xp_need) this.lvlUp()
    }

    // Increasing the player level.
    lvlUp() {
        this.xp -= this.xp_need
        this.lvl++
        this.xp_need += cfg.xp_step
        console.log('lvl', this.lvl, this.xp_need)
        this.player_tank.hp = this.player_tank.maxHp
        this.state = 'pick'
        this.drawGui()
        this.picks = Phaser.Utils.Array.Shuffle(upgrade_list.slice()).slice(0, 3)

        let cx = cfg.w / 2
        let cy = cfg.h / 2
        this.pickUi = []
        this.pickUi.push(this.add.rectangle(cx, cy, cfg.w, cfg.h, 0x000000, 0.6))
        this.pickUi.push(this.add.text(cx, cy - 110, 'Level ' + this.lvl, {
            fontSize: '32px',
            color: '#ffffff'
        }).setOrigin(0.5))

        this.picks.forEach((up, i) => {
            let x = cx + (i - 1) * 200
            let box = this.add.rectangle(x, cy, 180, 110, 0x222a38).setStrokeStyle(2, 0xffffff)
            box.setInteractive()
            box.on('pointerdown', () => this.pickUpgrade(i))
            this.pickUi.push(box)
            this.pickUi.push(this.add.text(x, cy - 20, up.name, {
                fontSize: '20px',
                color: '#ffffff'
            }).setOrigin(0.5))
            this.pickUi.push(this.add.text(x, cy + 20, up.desc, {
                fontSize: '14px',
                color: '#aaaaaa',
                align: 'center',
                wordWrap: {
                    width: 160
                }
            }).setOrigin(0.5))
        })
    }

    // Adding an upgrade to player stats
    pickUpgrade(i) {
        this.picks[i].apply(this.player_tank)
        for (let piece of this.pickUi) piece.destroy()
        this.state = 'play'
        //QWEN - Recommended this line, added it to be safe though I think it's impossible for it to be called.
        if (this.xp >= this.xp_need) this.lvlUp()
    }

    // Player touched by enemy
    touched(e) {
        let player_tank = this.player_tank
        if (this.time.now < player_tank.invuln_time) {
            let a = Phaser.Math.Angle.Between(player_tank.x, player_tank.y, e.x, e.y)
            e.knock_x = Math.cos(a) * cfg.knockback_spd
            e.knock_y = Math.sin(a) * cfg.knockback_spd
            return
        }
        this.hurt(e.dmg)
        this.killIt(e)
    }

    // takes damage
    hurt(dmg) {
        let player_tank = this.player_tank
        player_tank.hp -= dmg
        player_tank.invuln_time = this.time.now + cfg.player_invuln_time
        if (player_tank.hp <= 0) this.die()
    }

    // Start menu.
    showStart() {
        this.state = 'start'
        let txt = this.add.text(cfg.w / 2, cfg.h / 2 - 60, 'Press Space to start', {
            fontSize: '28px',
            color: '#ffffff'
        }).setOrigin(0.5)
        this.input.keyboard.on('keydown-SPACE', ev => {
            if (ev.repeat || this.state != 'start') return
            txt.destroy()
            this.state = 'play'
        })
    }

    // Pause the game with 'P'.
    togglePause() {
        if (this.state == 'play') {
            this.state = 'pause'
            this.pauseTxt = this.add.text(cfg.w / 2, cfg.h / 2 - 60, 'Paused', {
                fontSize: '28px',
                color: '#ffffff'
            }).setOrigin(0.5)
        } else if (this.state == 'pause') {
            this.state = 'play'
            this.pauseTxt.destroy()
        }
    }

    // Player death behavior
    die() {
        if (this.state == 'dead') return
        this.state = 'dead'
        console.log('dead', this.run_time)
        this.addScore(this.run_time)
        this.drawGui()
        this.drawTop()
        let cx = cfg.w / 2
        let cy = cfg.h / 2
        this.add.rectangle(cx, cy, cfg.w, cfg.h, 0x000000, 0.6)
        this.add.text(cx, cy - 20, 'You died', {
            fontSize: '32px',
            color: '#ffffff'
        }).setOrigin(0.5)
        this.add.text(cx, cy + 20, 'Time  ' + timeStr(this.run_time), {
            fontSize: '20px',
            color: '#aaaaaa'
        }).setOrigin(0.5)
        this.time.delayedCall(2500, () => this.scene.restart())
    }

    // Update the leaderboard
    addScore(run_time) {
        best_time_list.push(run_time)
        best_time_list.sort((x, y) => y - x)
        best_time_list = best_time_list.slice(0, 3)
    }

    // Spawn enemies
    spawn(dt) {
        this.spawn_countdown -= dt
        if (this.spawn_countdown > 0) return
        let field_xp = 0
        for (let e of this.mobs) field_xp += e.xp
        if (field_xp >= this.xp_need - this.xp) return
        this.spawn_countdown = cfg.spawn_time / Math.pow(cfg.lvl_boost, this.lvl - 1)
        this.addEnemy(this.pickType())
    }

    // Decides which enemy type to spawn, semi randomly.
    pickType() {
        let list = ['circ']
        if (this.lvl >= cfg.triLvl) list.push('tri')
        if (this.lvl >= cfg.sqLvl) list.push('sq')
        return Phaser.Utils.Array.GetRandom(list)
    }

    // Spawn an enemy, with stats based on level
    addEnemy(kind) {
        let stats = cfg[kind]
        let lvl_mult = Math.pow(cfg.lvl_boost, this.lvl - 1)
        let ang = Math.random() * Math.PI * 2
        //QWEN
        let r = Phaser.Math.Between(cfg.arena + 10, cfg.ring - 10)
        let e = this.add.image(cfg.w / 2 + Math.cos(ang) * r, cfg.h / 2 + Math.sin(ang) * r, kind)
        //QWEN-end
        e.kind = kind
        e.r = stats.r
        e.hp = stats.hp * lvl_mult
        e.dmg = stats.dmg * lvl_mult
        e.spd = stats.spd * cfg.player_spd * lvl_mult
        e.xp = stats.xp
        e.knock_x = 0
        e.knock_y = 0
        if (kind == 'tri') {
            e.shot_countdown = 1000 / stats.fire_rate
            e.shotDmg = stats.shotDmg * lvl_mult
            e.shotSpd = stats.shotSpd * lvl_mult
        }
        if (kind == 'sq') e.orbit_dir = Math.random() < 0.5 ? 1 : -1
        this.mobs.push(e)
    }

    // Circle ai
    moveCircle(e, dt) {
        let sec = dt / 1000
        let a = Phaser.Math.Angle.Between(e.x, e.y, this.player_tank.x, this.player_tank.y)
        e.x += Math.cos(a) * e.spd * sec
        e.y += Math.sin(a) * e.spd * sec
    }
   
    // Triangle movement ai
    // Heavily relied on qwen for this: had difficulty making it rotate toward the player and slide along the wall
    moveTri(e, dt) {
        let sec = dt / 1000
        let player_tank = this.player_tank
        let cx = cfg.w / 2
        let cy = cfg.h / 2
         //QWEN
        let a = Phaser.Math.Angle.Between(e.x, e.y, player_tank.x, player_tank.y)
        e.rotation = a
        let d = Phaser.Math.Distance.Between(e.x, e.y, player_tank.x, player_tank.y)
        let toward = d > cfg.arena ? 1 : -1
        if (Math.abs(d - cfg.arena) < 2) toward = 0
        let move_x = Math.cos(a) * toward
        let move_y = Math.sin(a) * toward

        let center_dist = Phaser.Math.Distance.Between(cx, cy, e.x, e.y)
        let wall = e.inside ? cfg.arena - e.r : cfg.ring
        let out_x = (e.x - cx) / center_dist
        let out_y = (e.y - cy) / center_dist
        if (toward == -1 && center_dist >= wall - 1 && out_x * move_x + out_y * move_y > 0) {
            let slide_x = -out_y
            let slide_y = out_x
            if (slide_x * move_x + slide_y * move_y < 0) {
                slide_x = -slide_x
                slide_y = -slide_y
            }
            move_x = slide_x
            move_y = slide_y
        }
        //QWEN-end
        e.x += move_x * e.spd * sec
        e.y += move_y * e.spd * sec
        this.keepIn(e, wall)

        e.shot_countdown -= dt
        if (e.shot_countdown <= 0) {
            this.triShot(e)
            e.shot_countdown = 1000 / cfg.tri.fire_rate
        }
    }
    // triangle combat ai
    triShot(e) {
        let b = this.add.image(e.x, e.y, 'enemy_shot')
        b.vx = Math.cos(e.rotation) * e.shotSpd
        b.vy = Math.sin(e.rotation) * e.shotSpd
        b.dmg = e.shotDmg
        b.inside = false
        this.enemy_shots.push(b)
    }
    //QWEN
    // I was entirely lost on how to make the square orbit the player. My original idea was for the square to be a support character, interfering with the player moreso than hurting them, but it's a lot more complicated to circle something than to move toward it.
    // square movement ai
    moveSquare(e, dt) {
        let sec = dt / 1000
        let a = Phaser.Math.Angle.Between(e.x, e.y, this.player_tank.x, this.player_tank.y)
        let d = Phaser.Math.Distance.Between(e.x, e.y, this.player_tank.x, this.player_tank.y)
        let in_x = Math.cos(a)
        let in_y = Math.sin(a)
        
        let pull = d > cfg.sq.orbit_dist ? 0.6 : 0
        let move_x = -in_y * e.orbit_dir + in_x * pull
        let move_y = in_x * e.orbit_dir + in_y * pull
        let len = Math.hypot(move_x, move_y)
        e.x += move_x / len * e.spd * sec
        e.y += move_y / len * e.spd * sec
        e.rotation = Math.atan2(move_y, move_x)
    }
    //QWEN-end
    // Enemy bullet ai
    moveEnemyShots(dt) {
        let sec = dt / 1000
        let cx = cfg.w / 2
        let cy = cfg.h / 2
        let player_tank = this.player_tank
        this.enemy_shots = this.enemy_shots.filter(b => {
            b.x += b.vx * sec
            b.y += b.vy * sec
            let d = Phaser.Math.Distance.Between(cx, cy, b.x, b.y)
            if (d < cfg.arena) b.inside = true
            if (b.inside && d > cfg.arena) {
                b.destroy()
                return false
            }
            if (Phaser.Math.Distance.Between(b.x, b.y, player_tank.x, player_tank.y) < cfg.player_radius + 3) {
                if (this.time.now >= player_tank.invuln_time) this.hurt(b.dmg)
                b.destroy()
                return false
            }
            return true
        })
    }

    // debounce the mobs
    noStack() {
        let list = this.mobs
        for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
                let e1 = list[i]
                let e2 = list[j]
                let dx = e2.x - e1.x
                let dy = e2.y - e1.y
                let d = Math.hypot(dx, dy)
                let min_dist = e1.r + e2.r
                if (d >= min_dist || d == 0) continue
                let push = (min_dist - d) / 2
                e1.x -= dx / d * push
                e1.y -= dy / d * push
                e2.x += dx / d * push
                e2.y += dy / d * push
            }
        }
    }
}

window.game = new Phaser.Game({
    type: Phaser.AUTO,
    width: cfg.w,
    height: cfg.h,
    backgroundColor: '#000000',
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
    },
    scene: Play
})
