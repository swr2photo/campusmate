Pod::Spec.new do |s|
  s.name = 'CampusTabBar'
  s.version = '1.0.0'
  s.summary = 'CampusMate UIKit tab bar for the existing Router navigator'
  s.description = s.summary
  s.author = 'CampusMate'
  s.license = { :type => 'MIT' }
  s.homepage = 'https://docs.expo.dev/modules/'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => '' }
  s.static_framework = true
  s.swift_version = '5.9'
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift}'
end
