"""Private trial math for Rook's saved 209-joint poses, in metres.

Offline only. Use fresh skinned positions each frame. Never accumulate offsets.
Requires numpy. The actor's skeleton order and bind space must match the capture.
"""

import numpy as np


def smooth(value):
    x = np.clip(value, 0, 1)
    return x * x * (3 - 2 * x)


def collar(rest):
    """Lower a small patch of the left rear Dorian knit near the hair."""
    result = np.array(rest, dtype=float, copy=True)
    local = (result - [-.058, 1.553, -.023]) / [.024, .024, .021]
    result[:, 1] -= .003 * np.exp(-np.sum(local ** 2, axis=1))
    return result.astype(np.float32)


class Panels:
    """One set of precomputed weights per coat. Inputs are in actor space."""

    def __init__(self, rest, arm, bones):
        self.pelvis = bones.index('pelvis')
        self.legs = [(bones.index('thigh_' + side), bones.index('calf_' + side))
                     for side in ('r', 'l')]
        x, y, z = np.asarray(rest, dtype=float).T
        self.side = smooth((x + .075) / .15)
        cloth = 1 - np.clip(arm, 0, 1)
        self.front = smooth((z - .02) / .13) * smooth((1.24 - y) / .18) * cloth
        self.peak = np.exp(-((y - .934) / .135) ** 2)
        self.flank = (smooth((abs(x) - .08) / .08) * smooth((1.24 - y) / .22)
                      * cloth * np.sign(x))
        self.back = (smooth((.04 - z) / .10) * smooth((1.05 - y) / .36)
                     * smooth((.89 - y) / .31) * cloth)
        self.tail = smooth((.70 - y) / .14)

    def move(self, skinned, matrices, *, vehicle=False):
        """Ease the front over raised thighs and lift the rear as knees fold."""
        result = np.array(skinned, dtype=float, copy=True)
        right, up, forward = matrices[self.pelvis, :3, :3].T
        flex = np.zeros(len(result))
        for (thigh, calf), side in zip(self.legs, (1 - self.side, self.side)):
            axis = matrices[thigh, :3, 1]
            angle = np.arctan2(-axis @ forward, axis @ up)
            flex += side * max(0, angle - .35)
            bend = np.arccos(np.clip(axis @ matrices[calf, :3, 1], -1, 1))
            lift = smooth((bend - .55) / 1.18) * self.back * smooth(side * 1.35)
            result += np.outer(lift, .225 * axis - .04 * matrices[thigh, :3, 2])
            if not vehicle:
                result -= np.outer(lift * self.tail * .055, matrices[thigh, :3, 2])
        ease = flex * (.032 + self.peak * .050) * self.front
        if not vehicle:
            ease *= 1 + .33 * (1 - smooth((flex - .75) / .45))
        result += np.outer(ease, forward + .75 * up)
        result += np.outer(.029 * self.flank * flex, right)
        result += np.outer(self.front * np.maximum(flex - .88, 0) * self.peak * .127, up)
        return result
