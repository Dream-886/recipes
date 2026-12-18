Pod::Spec.new do |s|
  s.name = 'ZhuojiSafeArea'
  s.version = '0.0.1'
  s.summary = 'Read iOS safe area insets for Zhuoji'
  s.license = 'MIT'
  s.homepage = 'https://app.aiyz.cloud'
  s.author = 'Zhuoji'
  s.source = { :git => 'https://github.com/Dream-886/recipes.git', :tag => '0.0.1' }
  s.source_files = 'ios/Sources/**/*.{swift,h,m}'
  s.ios.deployment_target = '13.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.1'
end
