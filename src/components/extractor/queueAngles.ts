import type { StartJobs } from '@/components/photoshoot/useStartJobs'
import { type Angle, angleJobs, BEND_STRENGTHS, type BentPoses, canBend, chosenImage, type MyPose } from '@/lib/poseAngles'
import { bendPose } from '@/lib/poseImage'
import type { ApiConfig } from '@/types/gallery'

async function bentPoses(pose: MyPose, angles: Angle[]): Promise<BentPoses> {
  const mannequin = canBend(pose) ? chosenImage(pose, pose.own) : undefined
  if (!mannequin) return {}
  const bend = (camera: 'high' | 'low') => Promise.all(BEND_STRENGTHS.map((strength) => bendPose(mannequin.url, camera, strength)))
  return {
    ...(angles.includes('俯视') && { 俯视: await bend('high') }),
    ...(angles.includes('仰视') && { 仰视: await bend('low') }),
  }
}

/** `count` images for each of these angles. */
export async function queueAngles(wanted: { pose: MyPose; angles: Angle[] }[], start: StartJobs, templateFor: (config: ApiConfig) => string | undefined, count = 1) {
  const bent = await Promise.all(wanted.map(({ pose, angles }) => bentPoses(pose, angles)))
  await start('pose', (config) => wanted.flatMap(({ pose, angles }, i) => angles.flatMap((angle) => angleJobs(pose, angle, count, config, bent[i], templateFor(config)))))
}
