/* Sample programs and the blank each one expects. */
(function (root) {
  const S = {
    hub: { title: 'Threaded hub', stock: { d: 60, stick: 95, mat: 'steel', tail: false }, draw: [
      { k: 'od', z: -30, nom: 36, tol: 0.05, t: 2 }, { k: 'od', z: -50, nom: 50, tol: 0.05, t: 2 }, { k: 'len', r: 9.5, nom: 60, tol: 0.1 },
      { k: 'dep', z: -22, r: 14.3, nom: 22, tol: 0.1 }, { k: 'id', z: -10, nom: 16, tol: 0.05, t: 6 }, { k: 'con', a: 4, b: 1, tol: 0.05 }], code: `%
O1001 (THREADED HUB)
(BLANK 60 DIA, 95 OUT OF THE CHUCK)
G21 G40 G99
G28 U0 W0
G50 S2500
(--- T1 FACE AND ROUGH TURN)
T0101
G96 S180 M4
G0 X64 Z0 M8
G1 X-1.6 F0.2
G0 X62 Z2
G71 U2 R0.5
G71 P10 Q20 U0.4 W0.1 F0.3
N10 G0 X20
G1 Z0 F0.12
X24 Z-2
Z-22
X30
G3 X36 Z-25 R3
G1 Z-34
G2 X44 Z-38 R4
G1 X50 Z-46
Z-66
N20 X61
G28 U0 W0 M9
(--- T2 FINISH TURN)
T0202
G96 S240 M4
G0 X62 Z2 M8
G70 P10 Q20
G28 U0 W0 M9
(--- T3 THREAD RELIEF AND GROOVE)
T0303
G96 S120 M4
G0 X34 Z-22 M8
G1 X20 F0.08
G4 X0.3
G0 X54
Z-57
G1 X42 F0.08
G4 X0.3
G0 X64
G28 U0 W0 M9
(--- T4 THREAD M24 X 1.5)
T0404
G97 S900 M3
G0 X28 Z5 M8
G76 P020060 Q50 R0.05
G76 X22.16 Z-20.5 P920 Q300 F1.5
G28 U0 W0 M9
(--- T5 DRILL 14 DIA)
T0505
G97 S1100 M3
G0 X0 Z4 M8
G74 R1
G74 Z-36 Q9000 F0.18
G28 U0 W0 M9
(--- T6 BORE 16 DIA)
T0606
G96 S140 M4
G0 X13 Z2 M8
G71 U0.8 R0.3
G71 P30 Q40 U-0.3 W0.1 F0.15
N30 G0 X18
G1 Z0 F0.08
X16 Z-1
Z-26
N40 X13
G70 P30 Q40
G28 U0 W0 M9
(--- T7 PART OFF)
T0707
G96 S110 M4
G0 X64 Z-63 M8
G1 X20 F0.1
X-0.4 F0.05
G0 X64
G28 U0 W0 M9
M5
M30
%` },
    pawn: { title: 'Brass chess pawn', stock: { d: 36, stick: 75, mat: 'brass', tail: false }, draw: [
      { k: 'od', z: -9, nom: 18, tol: 0.1, t: 2 }, { k: 'od', z: -17, nom: 18, tol: 0.05, t: 2 }, { k: 'len', r: 0, nom: 51, tol: 0.1 },
      { k: 'od', z: -48.2, nom: 34, tol: 0.05, t: 2 }, { k: 'con', a: 1, b: 3, tol: 0.05 }], code: `%
O1002 (CHESS PAWN)
(BLANK 36 DIA BRASS, 75 OUT OF THE CHUCK)
G21 G40 G99
G28 U0 W0
G50 S3000
(--- T1 FACE AND STEP DOWN)
T0101
G96 S220 M4
G0 X40 Z0 M8
G1 X-1.6 F0.15
G0 X38 Z2
G71 U1.5 R0.5
G71 P10 Q20 U0.6 W0.1 F0.25
N10 G0 X4
G1 Z0 F0.1
G3 X19 Z-9 R9.4
G1 Z-24
X26 Z-36
X29
Z-38
X34 Z-41
Z-53
N20 X37
G28 U0 W0 M9
(--- T2 REPEAT THE SHAPE, THEN FINISH)
T0202
G96 S260 M4
G0 X40 Z3 M8
G73 U3 W0 R4
G73 P30 Q40 U0.4 W0 F0.15
N30 G0 X-0.8
G1 Z0 F0.06
X0
G3 X12 Z-15.708 R9
G1 X18
Z-18.2
X11 Z-21.7
G2 X24 Z-36 R20
G1 X28
Z-38
G3 X34 Z-41 R3
G1 Z-53
N40 X37
G70 P30 Q40
G28 U0 W0 M9
(--- T3 LINE ROUND THE BASE)
T0303
G96 S120 M4
G0 X38 Z-45.5 M8
G1 X32.6 F0.05
G4 X0.2
G0 X38
G28 U0 W0 M9
(--- T7 PART OFF)
T0707
G96 S120 M4
G0 X40 Z-54 M8
G1 X-0.4 F0.06
G0 X40
G28 U0 W0 M9
M5
M30
%` },
    shaft: { title: 'Shaft with tailstock', stock: { d: 40, stick: 170, mat: 'aluminium', tail: true }, draw: [
      { k: 'od', z: -100, nom: 38, tol: 0.05, t: 2 }, { k: 'dep', z: -40, r: 12.1, nom: 40, tol: 0.1 }, { k: 'od', z: -95, nom: 38, tol: 0.05, t: 2 }], code: `%
O1003 (SHAFT BETWEEN CHUCK AND CENTRE)
(BLANK 40 DIA ALUMINIUM, CENTRE HOLE)
G21 G40 G99
G28 U0
G28 W0
M21 (TAILSTOCK FORWARD)
G50 S3000
(--- T1 ROUGH)
T0101
G96 S300 M4
G0 X42 Z2 M8
G71 U2 R0.5
G71 P10 Q20 U0.4 W0.1 F0.35
N10 G0 X16
G1 Z0 F0.12
X20 Z-2
Z-40
X25
X26 Z-40.5
Z-85
G2 X32 Z-88 R3
G1 X34
G3 X38 Z-90 R2
G1 Z-150
N20 X41
G28 U0 M9
G28 W0
(--- T2 FINISH)
T0202
G96 S360 M4
G0 X42 Z2 M8
G70 P10 Q20
G28 U0 M9
G28 W0
(--- T3 GROOVES)
T0303
G97 S1200 M4
G0 X42 Z-40 M8
G0 X28
G1 X17 F0.08
G0 X42
G0 Z-110
G75 R0.5
G75 X30 Z-134 P1500 Q8000 F0.1
G28 U0 M9
G28 W0
(--- T4 THREAD M20 X 1.5)
T0404
G97 S1000 M3
G0 X24 Z4 M8
G92 X19.4 Z-38.5 F1.5
X18.9
X18.55
X18.3
X18.16
G28 U0 M9
G28 W0
M5
M22 (TAILSTOCK BACK)
M30
%` }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = S; else root.SAMPLES = S;
})(typeof self !== 'undefined' ? self : this);
