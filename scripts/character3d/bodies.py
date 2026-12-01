"""Clothes, bodies and hand props for the fourteen tabletop figures.

L and R denote the viewer's left and right. All geometry lives in joint space.
"""

from math import cos, sin, tau
import numpy as np

INK = "#2C233D"
CREAM = "#FFF2CA"
IVORY = "#FFF8EE"
GOLD = "#FFC336"
SKIN = "#FFA867"
DARK_SKIN = "#A85231"
SIDES = (("L", -1), ("R", 1))


def stroke(m, parent, points, radius, color):
    m.tube(parent, points, [radius] * len(points), color)


def disc(m, parent, xyz, width, height, color, depth=.025, tilt=0):
    m.oval(parent, xyz, (width, height, depth), color, rot=(0, 0, tilt))


def soft_form(m, parent, rings, color, center=(0,0,0)):
    """One smooth continuous surface, from elliptical sections listed bottom to top."""
    segments = 24
    vertices, normals, faces = [], [], []
    for j,(y,rx,rz) in enumerate(rings):
        lo,hi=rings[max(0,j-1)],rings[min(len(rings)-1,j+1)]
        slope_x=(hi[1]-lo[1])/(hi[0]-lo[0]); slope_z=(hi[2]-lo[2])/(hi[0]-lo[0])
        for i in range(segments):
            a=tau*i/segments; x,z=cos(a),sin(a)
            vertices.append((rx*x,y,rz*z))
            normals.append((rz*x,-rz*slope_x*x*x-rx*slope_z*z*z,rx*z))
            if j:
                low=(j-1)*segments+i; beside=(j-1)*segments+(i+1)%segments
                faces.extend(((low,low+segments,beside+segments),(low,beside+segments,beside)))
    for j,ny in ((0,-1),(len(rings)-1,1)):
        center_id=len(vertices)
        vertices.append((0,rings[j][0],0)); normals.append((0,ny,0))
        for i in range(segments):
            a=j*segments+i; b=j*segments+(i+1)%segments
            faces.append((center_id,a,b) if ny<0 else (center_id,b,a))
    m.mesh(parent,vertices,faces,np.asarray(normals),color,center)


def limb(m, parent, length, upper, lower, color, depth=.95):
    # Full-width sleeve and trouser ends overlap the elbow, knee and wrist pivots even when bent.
    sections=[(-length-.068,lower*.22),(-length-.049,lower*.73),(-length-.021,lower*.95),
              (-length+.034,lower),(-length*.52,(upper+lower)*.51),(-.068,upper),
              (-.014,upper*1.01),(.034,upper*.91),(.067,upper*.66),(.084,upper*.24)]
    soft_form(m,parent,[(y,r,r*depth) for y,r in sections],color)


def neck(m, color, width, feathered=False):
    # The upper volume moves with the head, overlapping its socket and the torso below.
    soft_form(m,"chest",[(.265,width*.93,width*.87),(.325,width,width*.91),
                         (.427,width*.91,width*.82),(.492,width*.79,width*.73)],color)
    m.oval("head",(0,.006,-.002),(width*.9,.135,width*.83),color)
    if feathered:
        m.oval("chest",(0,.285,.104),(width*1.13,.203,.164),color)


def arms(m, sleeve, cuff, skin, *, width=.145, puffy=False, gloves=None, palms=()):
    for side, sign in SIDES:
        upper, fore = "upper" + side, "fore" + side
        limb(m,upper,.34,width,width*.83,sleeve)
        if puffy:
            m.oval(upper, (sign * .012, -.045, .005), (width * 1.22, .16, width * 1.2), sleeve)
        limb(m,fore,.30,width*.87,width*.72,cuff)
        hand(m, side, gloves or skin, "open" if side in palms else "grip")


def hand(m, side, color, kind="grip"):
    parent = "hand" + side
    sign = -1 if side == "L" else 1
    if kind == "open":
        m.oval(parent, (0, -.009, .045), (.13, .148, .081), color)
        for x, length in ((-.083, .087), (-.029, .13), (.028, .133), (.079, .10)):
            m.oval(parent, (sign * x, .077 + length * .35, .048), (.037, length, .041), color,
                   rot=(0, 0, -sign * x * 58))
        m.oval(parent, (-sign * .118, .018, .063), (.049, .091, .05), color, rot=(0, 0, -sign * 34))
    else:
        m.oval(parent, (0, -.022, .05), (.13, .125, .112), color)
        m.oval(parent, (-sign * .066, .025, .108), (.068, .089, .055), color, rot=(0, 0, sign * 32))
        m.oval(parent, (sign * .029, -.032, .119), (.085, .055, .044), color)


def legs(m, pants, boots, *, width=.145, shoe=.167, turn=6, soles=None):
    for side, sign in SIDES:
        thigh, shin, foot = "thigh" + side, "shin" + side, "foot" + side
        limb(m,thigh,.35,width,width*.87,pants,1.02)
        limb(m,shin,.31,width*.88,width*.74,boots,1.04)
        m.oval(foot, (sign * .011, -.050, .090), (shoe, .111, shoe * 1.47), boots,
               rot=(0, sign * turn, 0))
        if soles:
            m.oval(foot, (sign * .011, -.103, .091), (shoe * .97, .055, shoe * 1.46), soles,
                   rot=(0, sign * turn, 0))


def tunic(m, chest, hem, *, width=.43, depth=.31, skirt=.39):
    soft_form(m,"chest",[(-.249,width*.76,depth*.73),(-.208,width*.90,depth*.88),
                          (-.150,width*.96,depth*.96),(-.020,width,depth),
                          (.115,width*.995,depth*.96),(.203,width*.91,depth*.82),
                          (.279,width*.65,depth*.64),(.314,width*.46,depth*.45)],chest)
    soft_form(m,"hips",[(-.164,skirt*.48,depth*.48),(-.142,skirt*.82,depth*.78),
                        (-.100,skirt*.955,depth*.92),(.015,skirt,depth*.98),
                        (.147,skirt*.98,depth*.96),(.233,width*.936,depth*.92),
                        (.255,width*.90,depth*.86)],hem)


def cloak(m, color, lining, width=.53, length=.86):
    outline = [(-.17, .075), (-width * .74, -.04), (-width, -length * .80),
               (-width * .92, -length), (0, -length * .94), (width * .92, -length),
               (width, -length * .8), (width * .74, -.04), (.17, .075)]
    m.shape("cape", outline, .105, color, center=(0, 0, -.048), bevel=.055)
    m.shape("cape", [(x * .89, y * .97) for x, y in outline], .042, lining,
            center=(0, -.01, .022), bevel=.028)


def collar(m, color, medal=None):
    m.oval("chest", (0, .265, 0), (.35, .14, .294), color)
    if medal:
        disc(m, "chest", (0, .222, .282), .098, .103, medal, .042)


def belt(m, color, buckle=None):
    m.oval("hips", (0, .227, .005), (.39, .083, .306), color)
    if buckle:
        m.box("hips", (0, .225, .303), (.185, .136, .065), buckle, radius=.026)
        m.box("hips", (0, .225, .339), (.097, .065, .02), color, radius=.012)


def wolf_tail(m, color, tip=None):
    path = [(0, -.06, -.02), (-.20, -.24, -.04), (-.45, -.32, -.02), (-.66, -.28, .025),
            (-.82, -.13, .07), (-.90, .045, .09), (-.91, .19, .085), (-.895, .279, .075)]
    m.tube("tail", path, [.115, .171, .225, .238, .203, .139, .064, .009], color)
    if tip:
        m.tube("tail", path[5:], [.139, .065, .012], tip)


def wolf_paws(m, fur, palm):
    for side, sign in SIDES:
        upper, fore, paw = "upper" + side, "fore" + side, "hand" + side
        limb(m,upper,.34,.135,.114,fur)
        limb(m,fore,.30,.118,.092,fur)
        m.oval(paw, (sign * .033, -.008, .068), (.158, .098, .125), fur, rot=(0, 0, sign * 8))
        disc(m, paw, (sign * .037, -.006, .183), .078, .049, palm, .019)
        for dx, dy in ((-.071, -.005), (.018, .016), (.101, -.006)):
            m.oval(paw, (sign * (.031 + dx), .082 + dy, .105),
                   (.047, .074, .055), fur, rot=(0, 0, -sign * (dx*110+4)))
            disc(m,paw,(sign*(.031+dx),.103+dy,.149),.027,.032,palm,.012)
        m.oval(paw, (-sign * .109, .03, .07), (.06, .073, .076), fur)


def red_wolf(m):
    fur = "#46517E"
    tunic(m, fur, fur, width=.39, depth=.300, skirt=.338)
    m.oval("chest", (0, -.094, .205), (.252, .295, .116), "#5C6798")
    legs(m, fur, "#343854", width=.117, shoe=.156, turn=11)
    wolf_tail(m, fur)
    wolf_paws(m, fur, "#747FAB")
    collar(m, "#DB2342")
    m.oval("chest", (-.08, .23, .248), (.26, .127, .094), "#EF304A", rot=(0, 0, -10))
    m.shape("scarf", [(-.075, .03), (.095, .02), (.07, -.21), (.012, -.53),
                      (-.075, -.47), (-.159, -.51), (-.132, -.29)],
            .081, "#E52746", center=(-.022, -.019, .055), rot=(0, 3, -9), bevel=.039)


def beauty(m):
    tunic(m, "#68143F", "#501336", width=.355, depth=.28, skirt=.43)
    legs(m, "#68143F", "#43132F", width=.118, shoe=.147)
    cloak(m, "#92204F", "#65163E", width=.565)
    for sign in (-1, 1):
        m.shape("chest", [(sign * .03, .09), (sign * .365, .35), (sign * .25, .05)],
                .095, "#89194E", center=(0, -.005, .204), bevel=.032)
    disc(m, "chest", (0, .136, .289), .08, .101, GOLD, .036)
    m.shape("chest", [(-.25, -.32), (-.13, -.37), (.22, .12), (.105, .15)],
            .034, "#9F275C", center=(0, -.001, .261), bevel=.018)
    arms(m, "#961955", "#AE2266", "#AD2166", width=.118)
    wolf_tail(m, "#A32263", "#C73875")
    p = "handR"
    stroke(m, p, [(0, -.115, .088), (.018, .079, .10), (.08, .238, .10), (.095, .432, .10)], .024, "#24795C")
    for x, y, zrot in ((.02, .169, 35), (.13, .22, -45)):
        m.oval(p, (x, y, .108), (.049, .103, .026), "#328B62", rot=(0, 0, zrot))
    for i, (x, y, z) in enumerate(((-.052, -.018, 0), (.048, -.013, .008), (-.012, .042, -.024), (0, .015, .05))):
        m.oval(p, (.095 + x, .414 + y, .115 + z), (.102, .094, .081),
               ("#BC1440", "#EE2542", "#CF1637", "#E82040")[i], rot=(0, 0, i * 23))
    disc(m, p, (.103, .439, .232), .046, .025, "#AA123B", .014, -18)


def seer(m):
    tunic(m, "#532064", "#54206D", width=.407, depth=.304, skirt=.455)
    legs(m, "#4D215F", "#37223E", width=.129, shoe=.149)
    cloak(m, "#782C91", "#54216B", width=.54, length=.92)
    arms(m, "#75248D", "#5B2271", SKIN, width=.136)
    collar(m, "#783192", GOLD)
    p = "handL"
    m.oval(p, (.302, .123, .263), (.323, .328, .303), "#17CBC9")
    m.oval(p, (.224, .218, .526), (.07, .036, .02), "#B0F7EA", rot=(0, 0, 29))
    disc(m, p, (.309, .10, .552), .150, .080, IVORY, .032)
    disc(m, p, (.314, .10, .579), .043, .066, "#149B9F", .015)
    for dx, til in ((-.092, 28), (0, 0), (.092, -28)):
        m.oval(p, (.307 + dx, .220 - abs(dx) * .18, .535),
               (.014, .04, .013), IVORY, rot=(0, 0, til))


def potion(m, side, positive):
    p = "hand" + side
    sg = -1 if side == "L" else 1
    x = sg * .056
    body = "#22C66D" if positive else "#A03986"
    light = "#AAEFC7" if positive else "#E2ADE4"
    m.oval(p, (x, -.143, .193), (.164, .167, .124), body)
    m.cone(p, (x, -.095, .184), (x, .083, .184), .130, .064, body)
    m.box(p, (x, .106, .181), (.143, .139, .12), light, radius=.035, rot=(0, 0, -sg * 4))
    m.box(p, (x, .175, .181), (.158, .060, .133), light, radius=.025)
    if positive:
        m.box(p, (x, -.152, .321), (.038, .131, .023), IVORY, radius=.012)
        m.box(p, (x, -.152, .321), (.123, .037, .024), IVORY, radius=.012)
    else:
        for slope in (-1, 1):
            stroke(m, p, [(x-.064, -.155 - slope*.061, .321), (x+.064, -.155 + slope*.061, .321)], .016, IVORY)
            for dx in (-1, 1):
                disc(m, p, (x+dx*.064, -.155+slope*dx*.061, .323), .026, .025, IVORY, .014)


def witch(m):
    tunic(m, "#66306F", "#4A214C", width=.389, depth=.281, skirt=.407)
    cloak(m, "#57205F", "#75337F", width=.53)
    legs(m, "#49264E", "#332037", width=.112, shoe=.151, turn=13)
    arms(m, "#73307B", "#63306E", SKIN, width=.122)
    m.oval("chest", (0, .262, .10), (.262, .116, .195), "#54245E")
    belt(m, "#3D2245")
    potion(m, "L", True)
    potion(m, "R", False)


def guard(m):
    tunic(m, "#355260", "#293B51", width=.475, depth=.338, skirt=.414)
    legs(m, "#354455", "#364054", width=.157, shoe=.177, soles="#283040")
    belt(m, "#684630", GOLD)
    for side, sign in SIDES:
        upper, fore = "upper"+side, "fore"+side
        limb(m,upper,.34,.157,.137,"#AD6038")
        m.oval(upper, (sign*.025, -.018, .005), (.220, .183, .207), "#FAB62A")
        limb(m,fore,.30,.143,.112,"#A8633D")
        m.oval(fore, (0, -.233, .02), (.161, .113, .159), "#E9A028")
        hand(m, side, "#F2A15E")
    p = "handL"
    shield = [(-.405, .316), (-.300, .397), (0, .501), (.300, .397), (.405, .316),
              (.388, -.032), (.302, -.238), (.165, -.391), (0, -.47),
              (-.165, -.391), (-.302, -.238), (-.388, -.032)]
    for scale, z, depth, color in ((1, .265, .124, "#36CEBF"), (.833, .332, .059, "#128F8C"),
                                   (.46, .371, .041, "#46D7C6")):
        m.shape(p, [(x*scale,y*scale) for x,y in shield], depth, color,
                center=(.297, .08, z), bevel=.035*scale)
    m.box(p, (.042, 0, .164), (.116, .238, .118), "#376D67", radius=.035)


def hunter(m):
    tunic(m, "#20594C", "#205446", width=.389, depth=.283, skirt=.361)
    legs(m, "#304D41", "#6B402C", width=.13, shoe=.16, turn=9, soles="#4A3228")
    belt(m, "#693B27", "#EDA62D")
    for x in (-.18, .18):
        m.oval("chest", (x, .222, .175), (.219, .123, .119), "#F7DCA6", rot=(0, 0, x*100))
    arms(m, "#EC7B1D", "#E46F18", "#FBA45B", width=.132)
    p = "handR"
    # One solid, stylized hunting prop. The far end crosses in front of the left hand.
    outline = [(-.81,-.317), (-.735,-.349), (-.531,-.211), (-.306,-.123), (-.064,.023),
               (.065,.157), (.035,.211), (-.054,.178), (-.292,.014), (-.555,-.116),
               (-.769,-.209)]
    m.shape(p, outline, .125, "#86502F", center=(0,.031,.228), bevel=.028)
    m.tube(p, [(-.31,-.008,.229),(-.085,.142,.229),(.134,.376,.229),(.286,.54,.229)],
           [.059,.057,.051,.047], "#573B44")
    m.tube(p, [(-.07,.123,.242),(.05,.237,.242),(.16,.366,.242)],
           [.073,.076,.047], "#975D37")


def elder(m):
    tunic(m, "#076D70", "#07565B", width=.431, depth=.302, skirt=.428)
    legs(m, "#165B5D", "#364744", width=.122, shoe=.150)
    arms(m, "#08777A", "#248E8E", DARK_SKIN, width=.126, palms=("L",))
    m.shape("chest", [(-.146,.275),(-.096,.285),(.072,-.273),(.029,-.307)],
            .026,"#299493",center=(0,0,.287),bevel=.012)
    p = "handR"
    m.box(p, (.011,.025,.13), (.054,.390,.056), "#245452",radius=.021)
    m.box(p, (.011,.277,.136), (.351,.268,.071), "#124344",radius=.077)
    m.box(p, (.011,.277,.176), (.307,.226,.035), IVORY,radius=.058)
    for x in (-.070,.070):
        disc(m,p,(x+.011,.271,.198),.032,.032,"#164F50",.013)
    stroke(m,p,[(-.072,.196,.214),(.094,.362,.214)],.020,"#F14E42")


def jester(m):
    tunic(m,"#CA204A","#AE1D48",width=.373,depth=.271,skirt=.347)
    legs(m,"#B8224A","#7E2243",width=.115,shoe=.146,turn=15)
    arms(m,"#B91D4B","#D52451",SKIN,width=.128,puffy=True)
    collar(m,"#FFB72A")
    for x in (-.19,0,.19):
        m.shape("chest",[(-.095,.045),(.088,.045),(0,-.079)],.076,"#FFC131",
                center=(x,.209,.228-abs(x)*.25),bevel=.027)
    for y in (.025,-.145):
        disc(m,"chest",(0,y,.275),.048,.05,GOLD,.02)
    p = "handR"
    m.box(p,(.082,.283,.159),(.438,.580,.089),"#FFEDCD",radius=.048,rot=(0,0,-8))
    mask=[(-.123,.101),(-.071,.086),(0,.035),(.071,.086),(.123,.101),(.114,-.021),
          (.065,-.098),(0,-.135),(-.07,-.095),(-.113,-.022)]
    m.shape(p,[(x*1.25,y*1.25) for x,y in mask],.034,"#963B82",
            center=(.088,.288,.212),rot=(0,0,-8),bevel=.018)
    for x in (-.059,.059):
        stroke(m,p,[(.088+x-.029,.303,.241),(.088+x,.321,.241),(.088+x+.029,.304,.241)],.0115,IVORY)
    stroke(m,p,[(.027,.245,.239),(.086,.222,.239),(.147,.243,.239)],.0115,IVORY)


def knight(m):
    tunic(m,"#7872BC","#5D5797",width=.442,depth=.303,skirt=.357)
    legs(m,"#8A87D0","#474875",width=.143,shoe=.184,soles="#353651")
    for side, sign in SIDES:
        thigh, shin = "thigh"+side, "shin"+side
        m.oval(thigh,(0,-.05,.011),(.158,.147,.148),"#A4A1E3")
        m.oval(shin,(0,-.145,.072),(.128,.182,.116),"#6C6CB0")
        m.oval(shin,(0,.004,.107),(.122,.102,.072),"#9291D3")
        limb(m,"upper"+side,.34,.139,.12,"#7E7CC7")
        m.oval("upper"+side,(sign*.018,-.073,0),(.198,.172,.183),"#9D97DD")
        limb(m,"fore"+side,.30,.128,.108,"#8C89D3")
        m.oval("fore"+side,(0,-.231,.018),(.14,.087,.135),"#B92A46")
        hand(m,side,"#C52A48","open" if side=="R" else "grip")
    cloak(m,"#B51D40","#DE2A49",width=.585,length=.889)
    m.oval("chest",(0,.029,.166),(.380,.283,.180),"#9994D3")
    collar(m,"#615C98",GOLD)


def crow(m):
    soft_form(m,"chest",[(-.240,.246,.213),(-.161,.369,.301),(.015,.418,.362),
                         (.166,.386,.315),(.283,.290,.256),(.330,.205,.197)],"#38375F")
    soft_form(m,"hips",[(-.181,.169,.161),(-.121,.249,.231),(.04,.322,.272),
                        (.166,.352,.280),(.261,.321,.237)],"#34345A")
    # The wings are independent feather fans, bent at upper wing and wrist.
    for side, sign in SIDES:
        m.oval("chest",(sign*.301,.125,-.033),(.209,.245,.229),"#38375F")
        limb(m,"upper"+side,.34,.181,.148,"#41416C",.73)
        m.oval("upper"+side,(sign*.092,-.218,-.057),(.117,.246,.078),"#41416C",
               rot=(0,0,sign*15))
        limb(m,"fore"+side,.30,.15,.092,"#41416C",.67)
        m.oval("fore"+side,(sign*.079,-.207,-.047),(.076,.222,.068),"#393961",
               rot=(0,0,sign*19))
        paw="hand"+side
        m.oval(paw,(0,.014,.029),(.132,.114,.085),"#3B3A60")
        for dx,dy,length in ((-.071,-.068,.104),(0,-.108,.143),(.076,-.072,.116)):
            m.oval(paw,(sign*dx,dy,.055),(.050,length,.052),"#44436E",rot=(0,0,sign*dx*107))
        m.oval("thigh"+side,(0,-.101,-.013),(.134,.228,.141),"#302F51")
        m.oval("thigh"+side,(sign*.043,-.204,-.051),(.088,.178,.087),"#302F51",
               rot=(0,0,sign*7))
        m.tube("shin"+side,[(0,0,0),(0,-.14,0),(0,-.31,.019)],
               [.060,.049,.054],"#353347")
        m.oval("foot"+side,(0,-.045,.048),(.086,.072,.118),"#393348")
        for dx in (-.081,.006,.080):
            m.tube("foot"+side,[(0,-.062,.080),(dx*.55,-.093,.155),(dx,-.113,.211)],
                   [.037,.029,.015],"#393348")
    m.tube("tail",[(0,-.01,0),(0,-.18,-.14),(-.12,-.36,-.25),(-.18,-.42,-.29)],
           [.116,.156,.093,.01],"#2E2D50")
    paper="ticket"
    m.box(paper,(.043,-.125,.110),(.246,.291,.044),"#F2C944",radius=.019,rot=(0,0,4))
    m.box(paper,(.005,-.128,.141),(.074,.024,.019),INK,radius=.005)
    m.box(paper,(.005,-.128,.141),(.023,.078,.019),INK,radius=.005)
    m.box(paper,(.092,-.127,.141),(.026,.112,.019),INK,radius=.005)
    stroke(m,paper,[(.06,-.098,.142),(.091,-.073,.142)],.012,INK)
    ballot_box(m,"#8738A5","#AE59C4",.72)


def ballot_box(m,color,rim,x):
    p="prop"
    m.box(p,(x,.268,.130),(.600,.508,.419),color,radius=.065)
    m.box(p,(x,.505,.130),(.636,.092,.446),rim,radius=.038)
    m.box(p,(x,.554,.130),(.381,.014,.111),INK,radius=.020)
    m.box(p,(x,.535,.337),(.482,.014,.018),rim,radius=.005)


def white_king(m):
    tunic(m,"#4D2B56","#392740",width=.44,depth=.30,skirt=.395)
    legs(m,"#412C4B","#37293B",width=.126,shoe=.17)
    wolf_paws(m,"#654271","#906E9A")
    wolf_tail(m,"#E9D6C4","#F8F0E5")
    cloak(m,"#B92044","#DE3550",width=.64,length=1.02)
    for side,sg in SIDES:
        m.oval("chest",(sg*.29,.162,.072),(.172,.163,.208),"#F4E6D6",rot=(0,0,sg*15))
        m.shape("chest",[(sg*.16,.17),(sg*.29,.17),(sg*.36,-.365),(sg*.24,-.369)],
                .074,"#F6EBDC",center=(0,0,.173),bevel=.027)
        disc(m,"chest",(sg*.247,.150,.279),.082,.087,GOLD,.034)
    stroke(m,"chest",[(-.248,.150,.278),(-.120,.110,.305),(0,.105,.323),
                      (.120,.110,.305),(.248,.150,.278)],.031,"#F4AE21")


def keeper(m):
    tunic(m,"#124E50","#174847",width=.4,depth=.291,skirt=.397)
    legs(m,"#294847","#3B403B",width=.125,shoe=.158,soles="#2C3433")
    arms(m,"#1A6362","#286B68",SKIN,width=.14)
    cloak(m,"#195959","#277573",width=.531)
    collar(m,"#22696A")
    m.shape("chest",[(-.204,.230),(-.115,.244),(.180,-.298),(.110,-.323)],
            .045,"#294946",center=(0,0,.27),bevel=.017)
    p="handL"
    # The lantern hangs by its wire handle; the hand surrounds the very top of the bow.
    stroke(m,p,[(-.103,-.195,.100),(-.101,-.074,.100),(-.073,-.007,.100),
                (-.03,.018,.100),(.031,.019,.100),(.078,-.007,.100),
                (.106,-.074,.100),(.108,-.195,.100)],.018,"#79688D")
    m.box(p,(0,-.203,.104),(.272,.074,.201),"#8A7397",radius=.028)
    m.box(p,(0,-.346,.103),(.211,.226,.159),"#FFD96B",radius=.027)
    m.box(p,(0,-.349,.191),(.111,.177,.020),"#FFEBA0",radius=.014)
    for x in (-.096,.096):
        m.box(p,(x,-.353,.190),(.025,.265,.029),"#655A7D",radius=.008,
              rot=(0,0,-x*25))
    m.box(p,(0,-.479,.104),(.249,.067,.205),"#796785",radius=.024)
    p="prop"
    stone=[(-.283,-.322),(-.283,.146),(-.264,.223),(-.208,.304),(-.126,.361),
           (-.052,.384),(.050,.384),(.143,.349),(.221,.284),(.266,.198),(.291,-.322)]
    m.shape(p,stone,.192,"#827599",center=(.778,.411,.141),rot=(0,-6,0),bevel=.054)
    m.shape(p,[(x*.89,y*.92) for x,y in stone],.047,"#A69ABD",
            center=(.778,.427,.241),rot=(0,-6,0),bevel=.025)
    disc(m,p,(.787,.602,.276),.115,.118,"#796B91",.021)
    disc(m,p,(.787,.602,.297),.078,.08,"#A498B9",.015)
    m.box(p,(.778,.068,.142),(.637,.133,.290),"#847996",radius=.029)
    for x,tilt,length in ((.481,24,.122),(.517,-14,.157),(.542,-33,.11),(.981,26,.092),(1.014,-19,.150)):
        m.oval(p,(x,length,.283),(.028,length,.032),"#18736A",rot=(0,0,tilt))


def magician(m):
    tunic(m,"#612564","#49214B",width=.371,depth=.277,skirt=.352)
    legs(m,"#4D214F","#3C2541",width=.121,shoe=.153,soles="#302135")
    arms(m,"#702D74","#8B3D89",IVORY,width=.125,gloves="#FAEDF8")
    cloak(m,"#542056","#842C70",width=.488,length=.84)
    m.shape("chest",[(-.149,.244),(.149,.244),(0,-.215)],.071,
            "#F9E5DE",center=(0,-.005,.232),bevel=.032)
    for sg in (-1,1):
        m.shape("chest",[(sg*.087,.258),(sg*.247,.218),(sg*.218,.112),
                          (sg*.268,.088),(sg*.025,-.116)],.069,
                "#913C8B",center=(0,0,.239),bevel=.018)
        m.oval("chest",(sg*.098,.202,.298),(.091,.062,.040),"#EA2F65",
               rot=(0,0,-sg*17))
    disc(m,"chest",(0,.204,.330),.047,.045,"#C32155",.033)
    for side,sg in SIDES:
        p="hand"+side
        m.box(p,(sg*.067,.182,.147),(.334,.441,.061),"#FFF1DD",
              radius=.033,rot=(0,0,-sg*13))
        if side=="L":
            disc(m,p,(sg*.068,.201,.186),.083,.093,"#20A9B2",.013)
        else:
            m.shape(p,[(0,.103),(.076,0),(0,-.103),(-.076,0)],.023,
                    "#F35858",center=(sg*.068,.201,.186),rot=(0,0,-9),bevel=.009)


def villager(m):
    tunic(m,"#76AE37","#74A63A",width=.354,depth=.264,skirt=.337)
    legs(m,"#486763","#825A43",width=.117,shoe=.147,turn=8,soles="#644838")
    arms(m,"#7DB437","#83B742",SKIN,width=.12)
    m.oval("chest",(0,.280,.04),(.225,.078,.181),"#649936")
    m.shape("chest",[(-.231,-.195),(-.187,-.244),(-.018,-.238),(.024,-.193)],
            .026,"#65992F",center=(0,0,.240),bevel=.011)
    p="ticket"
    m.box(p,(.033,-.118,.092),(.214,.269,.034),"#FFF2D8",radius=.017,rot=(0,0,-7))
    ballot_box(m,"#DC3F4B","#FC615D",.72)


BUILDERS = {
    "狼人": red_wolf, "狼美人": beauty, "预言家": seer, "女巫": witch,
    "守卫": guard, "猎人": hunter, "禁言长老": elder, "白痴": jester,
    "骑士": knight, "乌鸦": crow, "白狼王": white_king, "守墓人": keeper,
    "魔术师": magician, "平民": villager,
}

NECKS = {"狼人":("#46517E",.186), "狼美人":("#A32263",.178), "白狼王":("#E9D6C4",.201),
         "预言家":("#532064",.215), "女巫":("#E89F65",.158), "守卫":("#B27351",.187),
         "猎人":("#CB8B58",.162), "禁言长老":("#A75D42",.189), "白痴":("#E99B59",.159),
         "骑士":("#706BAC",.185), "乌鸦":("#38375F",.230), "守墓人":("#CB8759",.166),
         "魔术师":("#DA965F",.162), "平民":("#E1A065",.157)}


def build_body(m, name):
    BUILDERS[name](m)
    neck(m,*NECKS[name],feathered=name=="乌鸦")
